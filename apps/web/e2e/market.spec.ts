import { expect, type Locator, type Page, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow, goldBalance, isSheetLayout } from "./helpers";
import { equipmentListing, emptyMarketMock, type MarketMock, type MockListing, repriceListing, stackListing } from "./market-fixture";
import { ids, type MockState, mockApi, populatedState } from "./mock-api";

const me = "Aventureiro_01";

interface MarketFixture {
  readonly state: MockState;
  readonly mock: MarketMock;
  readonly refs: Record<
    "boarBia" | "pelt" | "boarZe" | "potion" | "dust" | "ring" | "cap" | "helm" | "silver" | "expiredOwn" | "soldOwn" | "cancelledOwn",
    MockListing
  >;
}

/**
 * Conta com 5.000 de ouro e um mercado povoado: nove anúncios compráveis de outros jogadores (e um da própria conta), um anúncio
 * alheio já vencido (invisível na busca) e, em Meus anúncios, um ativo, um vencido, um vendido e um cancelado.
 */
function marketFixture(): MarketFixture {
  const state = populatedState();
  state.inventory = { ...state.inventory, gold: "5000" };
  const mock = emptyMarketMock();
  state.market = mock;
  const refs = {
    boarBia: stackListing(mock, { seller: "Mercador_Bia", itemId: "boar-tusk", quantity: 40, unit: 4 }),
    pelt: stackListing(mock, { seller: "Cacador_Ze", itemId: "wolf-pelt", quantity: 25, unit: 5 }),
    boarZe: stackListing(mock, { seller: "Cacador_Ze", itemId: "boar-tusk", quantity: 10, unit: 6 }),
    potion: stackListing(mock, { seller: me, itemId: "minor-health-potion", quantity: 4, unit: 12 }),
    dust: stackListing(mock, { seller: "Ferreira_Ana", itemId: "enhancement-dust", quantity: 100, unit: 30 }),
    ring: equipmentListing(mock, { seller: "Mercador_Bia", definitionId: "copper-ring", slot: "ring", rarity: "common", minimumLevel: 1, unit: 40,
      modifiers: [{ kind: "flat", stat: "maxHp", amount: 30 }] }),
    cap: equipmentListing(mock, { seller: "Ferreira_Ana", definitionId: "iron-cap", slot: "head", rarity: "uncommon", enhancementLevel: 2,
      minimumLevel: 4, unit: 250, classes: ["warrior", "paladin"], modifiers: [{ kind: "flat", stat: "physicalDefense", amount: 27 }] }),
    helm: equipmentListing(mock, { seller: "Mercador_Bia", definitionId: "ancient-tusk-helm", slot: "head", rarity: "rare", minimumLevel: 9,
      unit: 900, unavailable: true }),
    silver: equipmentListing(mock, { seller: "Cacador_Ze", definitionId: "silver-ring", slot: "ring", rarity: "epic", enhancementLevel: 10,
      minimumLevel: 6, unit: 1500, modifiers: [{ kind: "flat", stat: "criticalChanceBps", amount: 140 }] }),
    expiredOwn: stackListing(mock, { seller: me, itemId: "wolf-pelt", quantity: 5, unit: 9, hoursLeft: -2 }),
    soldOwn: stackListing(mock, { seller: me, itemId: "linen-cloth", quantity: 8, unit: 20 }),
    cancelledOwn: stackListing(mock, { seller: me, itemId: "copper-ore", quantity: 12, unit: 3 }),
  };
  stackListing(mock, { seller: "Ferreira_Ana", itemId: "linen-cloth", quantity: 3, unit: 2, hoursLeft: -1 });
  refs.soldOwn.listing = {
    ...refs.soldOwn.listing, status: "sold", quantitySold: "8", quantityRemaining: "0", closedAt: new Date().toISOString(),
  };
  refs.cancelledOwn.listing = {
    ...refs.cancelledOwn.listing, status: "cancelled", quantitySold: "4", quantityRemaining: "0", quantityReturned: "8",
    closedAt: new Date().toISOString(),
  };
  return { state, mock, refs };
}

async function openMarket(page: Page, tab = ""): Promise<void> {
  await page.goto(`/mercado${tab}`);
  await expect(page.getByRole("heading", { name: "Mercado", level: 1 })).toBeVisible();
}

function rows(page: Page) {
  return page.getByRole("main").getByRole("list", { name: "Anúncios à venda" }).locator(":scope > li");
}

function marketPager(page: Page, name: string) {
  return page.getByRole("navigation", { name, exact: true });
}

async function seekMarketRow(pager: Locator, target: Locator): Promise<void> {
  await expect(pager.or(target).first()).toBeVisible();
  const previous = pager.getByRole("button", { name: /anterior/i });
  const next = pager.getByRole("button", { name: /próxima/i });
  if (await target.isVisible()) return;
  while (await previous.count() && await previous.isEnabled()) await previous.click();
  while (!(await target.isVisible()) && await next.count() && await next.isEnabled()) await next.click();
  await expect(target).toBeVisible();
}

async function loadedPages(pager: Locator, rows: Locator): Promise<string[]> {
  await expect(rows.first()).toBeVisible();
  const collected = await rows.allTextContents();
  const next = pager.getByRole("button", { name: /próxima/i });
  while (await next.count() && await next.isEnabled()) {
    await next.click();
    collected.push(...await rows.allTextContents());
  }
  return collected;
}

async function seekSell(page: Page, name: string) {
  const button = page.getByRole("button", { name: `Anunciar: ${name}`, exact: true });
  await seekMarketRow(marketPager(page, "Paginação dos itens para vender"), button);
  return button;
}

function lastBody(mock: MarketMock, suffix: string): Record<string, unknown> {
  const sent = mock.requests.filter(({ path }) => path.endsWith(suffix));
  const body = sent.at(-1)?.body;
  if (typeof body !== "object" || body === null) throw new Error(`Sem corpo em ${suffix}.`);
  return Object.fromEntries(Object.entries(body));
}

test("mercado: navegação, abas e aviso de anúncio expirado", async ({ page }) => {
  const { state } = marketFixture();
  await mockApi(page, state);
  await page.goto("/");

  if (isSheetLayout(page)) {
    // Abaixo de 48rem o Mercado fica no menu Mais, com o aviso também na barra inferior.
    await expect(page.getByTestId("market-expired-dot")).toBeVisible();
    await page.getByRole("button", { name: "Mais" }).click();
    const more = page.getByRole("dialog", { name: "Mais" });
    await expect(more.getByTestId("market-expired-badge-more")).toHaveText(/1/);
    await capture(page, "80-mercado-menu-mais");
    await more.getByRole("link", { name: "Mercado" }).click();
  } else {
    const nav = page.getByRole("navigation", { name: "Principal" }).filter({ visible: true });
    await expect(nav.getByTestId("market-expired-badge")).toHaveText(/1/);
    await nav.getByRole("link", { name: "Mercado" }).click();
    await expect(nav.getByRole("link", { name: "Mercado" })).toHaveAttribute("aria-current", "page");
  }
  await expect(page).toHaveURL(/\/mercado$/);
  const main = page.getByRole("main");
  await expect(page.getByRole("heading", { name: "Mercado", level: 1 })).toBeVisible();

  const tabs = main.getByRole("tablist", { name: "Seções do Mercado" });
  await expect(tabs.getByRole("tab")).toHaveCount(4);
  await expect(tabs.getByRole("tab", { name: "Comprar" })).toHaveAttribute("aria-selected", "true");
  await expect(main.getByTestId("expired-banner")).toContainText("1 anúncio expirou e aguarda recolhimento");
  await expectNoHorizontalOverflow(page);

  await tabs.getByRole("tab", { name: "Vender" }).click();
  await expect(page).toHaveURL(/aba=vender/);
  await expectNoHorizontalOverflow(page);
  await tabs.getByRole("tab", { name: /Meus anúncios/ }).click();
  await expect(page).toHaveURL(/aba=anuncios/);
  await expect(main.getByTestId("expired-banner").getByRole("button")).toHaveCount(0);
  await tabs.getByRole("tab", { name: "Histórico" }).click();
  await expect(page).toHaveURL(/aba=historico/);
  await expect(main.getByTestId("history-empty")).toBeVisible();
  await expectNoHorizontalOverflow(page);

  // O botão do aviso leva aos anúncios expirados; setas trocam de aba.
  await tabs.getByRole("tab", { name: "Comprar" }).click();
  await main.getByRole("button", { name: "Ver anúncios expirados" }).click();
  await expect(tabs.getByRole("tab", { name: /Meus anúncios/ })).toHaveAttribute("aria-selected", "true");
  await tabs.getByRole("tab", { name: /Meus anúncios/ }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.getByRole("tab", { name: "Histórico" })).toBeFocused();
});

test("comprar: lista ordenada por preço, anúncio próprio e filtros coerentes", async ({ page }) => {
  const { state, refs } = marketFixture();
  await mockApi(page, state);
  const queries: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/api/market/listings") queries.push(url.search);
  });
  await openMarket(page);
  const main = page.getByRole("main");

  // Nove anúncios compráveis, do menor preço ao maior; o vencido de outro jogador não aparece.
  const pager = marketPager(page, "Páginas: Anúncios à venda");
  await expect(rows(page).first()).toContainText("Presa de javali");
  await expect(rows(page).first()).toContainText("Vendedor: Mercador_Bia");
  await expect(rows(page).first()).toContainText("Restam 40 de 40");
  const prices = await loadedPages(pager, rows(page).getByTestId("unit-price"));
  expect(prices).toHaveLength(9);
  const numbers = prices.map((text) => Number(text.replace(/\D/g, "")));
  expect(numbers).toEqual([...numbers].toSorted((a, b) => a - b));

  // Equipamento mostra "+N", raridade, atributos; sem definição na versão, os atributos ficam ocultos.
  const cap = page.locator(`[data-listing="${refs.cap.listing.id}"]`);
  await seekMarketRow(pager, cap);
  await expect(cap).toContainText("Capelo de ferro");
  await expect(cap.getByText("+2", { exact: true })).toBeVisible();
  await expect(cap).toContainText("Incomum");
  await expect(cap).toContainText("+27 Defesa física");
  await expect(cap).toContainText("Guerreiro, Paladino");
  const helm = page.locator(`[data-listing="${refs.helm.listing.id}"]`);
  await seekMarketRow(pager, helm);
  await expect(helm).toContainText("Atributos indisponíveis nesta versão do jogo.");
  await expect(helm.getByRole("list", { name: "Atributos" })).toHaveCount(0);

  // O anúncio da própria conta é marcado e não pode ser comprado.
  const own = page.locator(`[data-listing="${refs.potion.listing.id}"]`);
  await seekMarketRow(pager, own);
  await expect(own.getByTestId("own-tag")).toHaveText("Seu anúncio");
  await expect(own.getByRole("button", { name: /Comprar/ })).toBeDisabled();
  await expectNoHorizontalOverflow(page);
  await capture(page, "81-mercado-comprar");

  // Pilha: filtro por item; só filtros de pilha vão para a API.
  const openFilters = main.getByRole("button", { name: "Filtrar anúncios" });
  const closeFilters = main.getByRole("button", { name: "Ver anúncios", exact: true });
  async function changeFilter(change: () => Promise<unknown>, params: Record<string, string>) {
    const response = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === "/api/market/listings" && Object.entries(params).every(([key, value]) =>
        value === "" ? !url.searchParams.has(key) : url.searchParams.get(key) === value);
    });
    await change();
    await response;
  }
  await openFilters.click();
  await main.getByRole("radiogroup", { name: "Tipo de anúncio" }).getByText("Materiais e itens", { exact: true }).click();
  await changeFilter(() => main.getByLabel("Item procurado").selectOption("boar-tusk"), { itemId: "boar-tusk" });
  await closeFilters.click();
  const tusks = await loadedPages(pager, rows(page));
  expect(tusks).toHaveLength(2);
  expect(tusks[0]).toContain("Mercador_Bia");
  expect(tusks[1]).toContain("Cacador_Ze");
  await capture(page, "82-mercado-filtro-pilha");

  // Equipamento: espaço, classe, raridade, aprimoramento e nível exigido.
  await openFilters.click();
  await main.getByRole("radiogroup", { name: "Tipo de anúncio" }).getByText("Equipamentos", { exact: true }).click();
  await main.getByLabel("Espaço").selectOption("head");
  await changeFilter(() => main.getByLabel("Raridade").selectOption("uncommon"), { kind: "equipment", slot: "head", rarity: "uncommon" });
  await closeFilters.click();
  await expect(rows(page).first()).toContainText("Capelo de ferro");
  await openFilters.click();
  await main.getByLabel("Raridade").selectOption("");
  await main.getByLabel("Espaço").selectOption("");
  await changeFilter(() => main.getByLabel("Classe").selectOption("mage"), { classId: "mage", slot: "", rarity: "" });
  await main.getByLabel("Classe").selectOption("");
  await main.getByLabel("Aprimoramento mínimo").selectOption("2");
  await changeFilter(() => main.getByLabel("Aprimoramento máximo").selectOption("5"), { minEnhancement: "2", maxEnhancement: "5" });
  await main.getByLabel("Aprimoramento máximo").selectOption("1");
  await expect(main.getByText("O aprimoramento mínimo não pode superar o máximo.")).toBeVisible();
  await main.getByLabel("Aprimoramento máximo").selectOption("");
  await main.getByLabel("Aprimoramento mínimo").selectOption("");
  await changeFilter(() => main.getByLabel("Nível exigido, no máximo").fill("4"), { maxRequiredLevel: "4" });
  await expectNoHorizontalOverflow(page);
  await capture(page, "83-mercado-filtros-equipamento");
  await changeFilter(() => main.getByRole("button", { name: "Limpar filtros" }).click(), { maxRequiredLevel: "", kind: "equipment" });
  await main.getByLabel("Nível exigido, no máximo").fill("0");
  await expect(main.getByText("Informe um nível de 1 a 1.000.")).toBeVisible();

  // Nenhuma busca mistura filtros de pilha com os de equipamento (a API recusaria com 400).
  expect(queries.length).toBeGreaterThan(3);
  for (const search of queries) {
    const params = new URLSearchParams(search);
    const equipmentFilters = ["definitionId", "slot", "classId", "rarity", "minEnhancement", "maxEnhancement", "maxRequiredLevel"];
    if (params.has("itemId")) expect(equipmentFilters.some((name) => params.has(name)), search).toBe(false);
    if (params.get("kind") === "equipment") expect(params.has("itemId"), search).toBe(false);
  }
});

test("comprar: pilha parcial com total em BigInt, saldo e histórico", async ({ page }) => {
  const { state, mock, refs } = marketFixture();
  await mockApi(page, state);
  await openMarket(page);
  const row = page.locator(`[data-listing="${refs.boarBia.listing.id}"]`);
  await row.getByRole("button", { name: "Comprar: Presa de javali" }).click();

  const dialog = page.getByRole("dialog", { name: "Comprar item" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByTestId("purchase-seller")).toHaveText("Mercador_Bia");
  await expect(dialog.getByTestId("purchase-unit-price")).toHaveText("4 de ouro");
  await expect(dialog.getByTestId("purchase-remaining")).toHaveText("40 de 40");
  await expect(dialog.getByTestId("purchase-total")).toHaveText("4 de ouro");
  await expect(dialog.getByTestId("purchase-balance")).toHaveText("5.000");
  await capture(page, "84-mercado-compra-dialogo");

  const quantity = dialog.getByLabel("Quantidade a comprar");
  await quantity.fill("41");
  await expect(dialog.getByText("Informe uma quantidade de 1 a 40.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Confirmar compra" })).toBeDisabled();
  await quantity.fill("0");
  await expect(dialog.getByRole("button", { name: "Confirmar compra" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Tudo" }).click();
  await expect(quantity).toHaveValue("40");
  await quantity.fill("5");
  await expect(dialog.getByTestId("purchase-total")).toHaveText("20 de ouro");
  await expect(dialog.getByText("Ouro depois")).toBeVisible();
  await dialog.getByRole("button", { name: "Confirmar compra" }).click();
  await expect(dialog).toBeHidden();

  expect(lastBody(mock, "/purchase")).toEqual({ quantity: "5", expectedUnitPriceGold: "4" });
  expect(mock.requests.at(-1)?.key).toMatch(/^[0-9a-f-]{36}$/);
  await expect(page.getByTestId("market-notice")).toContainText("Compra concluída: 5 × Presa de javali por 20 de ouro.");
  await expect(goldBalance(page, "4.980")).toBeVisible();
  await expect(row).toContainText("Restam 35 de 40");
  expect(state.inventory.stacks.find(({ itemId }) => itemId === "boar-tusk")?.quantity).toBe("19");
  await expectNoHorizontalOverflow(page);
});

test("comprar: ouro insuficiente desabilita a confirmação e mostra quanto falta", async ({ page }) => {
  const { state, refs } = marketFixture();
  state.inventory = { ...state.inventory, gold: "100" };
  await mockApi(page, state);
  await openMarket(page);
  const dust = page.locator(`[data-listing="${refs.dust.listing.id}"]`);
  await seekMarketRow(marketPager(page, "Páginas: Anúncios à venda"), dust);
  await dust.getByRole("button", { name: "Comprar: Pó de aprimoramento" }).click();
  const dialog = page.getByRole("dialog", { name: "Comprar item" });
  await expectAdaptiveDialog(page, dialog);
  await dialog.getByLabel("Quantidade a comprar").fill("4");
  await expect(dialog.getByTestId("purchase-total")).toHaveText("120 de ouro");
  await expect(dialog.getByText("Ouro insuficiente: faltam 20.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Confirmar compra" })).toBeDisabled();
  await capture(page, "84b-mercado-compra-sem-ouro");
  await dialog.getByLabel("Quantidade a comprar").fill("3");
  await expect(dialog.getByRole("button", { name: "Confirmar compra" })).toBeEnabled();
  await expect(dialog.getByText("Ouro depois")).toBeVisible();
});

test("comprar: equipamento tem quantidade fixa e vai ao inventário", async ({ page }) => {
  const { state, mock, refs } = marketFixture();
  await mockApi(page, state);
  await openMarket(page);
  const cap = page.locator(`[data-listing="${refs.cap.listing.id}"]`);
  const pager = marketPager(page, "Páginas: Anúncios à venda");
  await seekMarketRow(pager, cap);
  await cap.getByRole("button", { name: "Comprar: Capelo de ferro" }).click();

  const dialog = page.getByRole("dialog", { name: "Comprar equipamento" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByLabel("Quantidade a comprar")).toHaveCount(0);
  await expect(dialog).toContainText("Capelo de ferro");
  await expect(dialog).toContainText("+27 Defesa física");
  await expect(dialog.getByTestId("purchase-total")).toHaveText("250 de ouro");
  await capture(page, "85-mercado-compra-equipamento");
  await dialog.getByRole("button", { name: "Confirmar compra" }).click();
  await expect(dialog).toBeHidden();

  expect(lastBody(mock, "/purchase")).toEqual({ quantity: "1", expectedUnitPriceGold: "250" });
  await expect(goldBalance(page, "4.750")).toBeVisible();
  await expect(cap).toHaveCount(0);

  await page.goto("/inventario");
  await expect(page.getByRole("button", { name: /Capelo de ferro\s*\+2\s*Incomum/ })).toBeVisible();
});

test("comprar: preço alterado (409) relê o anúncio e a confirmação seguinte usa o preço novo", async ({ page }) => {
  const { state, mock, refs } = marketFixture();
  await mockApi(page, state);
  await openMarket(page);
  const row = page.locator(`[data-listing="${refs.boarBia.listing.id}"]`);
  await row.getByRole("button", { name: "Comprar: Presa de javali" }).click();
  const dialog = page.getByRole("dialog", { name: "Comprar item" });
  await dialog.getByLabel("Quantidade a comprar").fill("10");
  await expect(dialog.getByTestId("purchase-total")).toHaveText("40 de ouro");

  // O vendedor muda o preço depois de a tela listar: nada é cobrado e o diálogo mostra o preço novo.
  repriceListing(refs.boarBia, 7);
  await dialog.getByRole("button", { name: "Confirmar compra" }).click();
  await expect(dialog.getByTestId("purchase-failure")).toHaveText("O preço mudou; confira a compra novamente.");
  await expect(dialog.getByText("Nada foi cobrado.")).toBeVisible();
  await expect(dialog.getByTestId("purchase-unit-price")).toHaveText("7 de ouro");
  await expect(dialog.getByTestId("purchase-total")).toHaveText("70 de ouro");
  await expect(goldBalance(page, "5.000")).toBeVisible();
  await expectAdaptiveDialog(page, dialog);
  await capture(page, "86-mercado-compra-preco-mudou");

  await dialog.getByRole("button", { name: "Confirmar compra" }).click();
  await expect(dialog).toBeHidden();
  const purchases = mock.requests.filter(({ path }) => path.endsWith("/purchase"));
  expect(purchases.map(({ body }) => body)).toEqual([
    { quantity: "10", expectedUnitPriceGold: "4" }, { quantity: "10", expectedUnitPriceGold: "7" },
  ]);
  // Cada confirmação com valores diferentes é uma ação nova e leva outra chave idempotente.
  expect(new Set(purchases.map(({ key }) => key)).size).toBe(2);
  await expect(goldBalance(page, "4.930")).toBeVisible();

  // Anúncio encerrado por outro comprador enquanto o diálogo estava aberto.
  const pelt = page.locator(`[data-listing="${refs.pelt.listing.id}"]`);
  await seekMarketRow(marketPager(page, "Páginas: Anúncios à venda"), pelt);
  await pelt.getByRole("button", { name: "Comprar: Pele de lobo" }).click();
  const second = page.getByRole("dialog", { name: "Comprar item" });
  refs.pelt.listing = { ...refs.pelt.listing, status: "sold", quantityRemaining: "0", quantitySold: "25" };
  await second.getByRole("button", { name: "Confirmar compra" }).click();
  await expect(second.getByTestId("purchase-failure")).toHaveText("Anúncio encerrado.");
  await expect(second.getByText("Este anúncio não está mais à venda.")).toBeVisible();
  await expect(second.getByRole("button", { name: "Confirmar compra" })).toBeDisabled();
  await expect(page.locator(`[data-listing="${refs.pelt.listing.id}"]`)).toHaveCount(0);
});

test("comprar: Carregar mais segue o cursor", async ({ page }) => {
  const { state, mock } = marketFixture();
  mock.pageSize = 4;
  await mockApi(page, state);
  await openMarket(page);
  const pager = marketPager(page, "Páginas: Anúncios à venda");
  const priceRows = rows(page).getByTestId("unit-price");
  const prices = await loadedPages(pager, priceRows);
  expect(prices).toHaveLength(4);
  const more = page.getByRole("button", { name: "Carregar mais" });
  // O paginador só muda quando o lote seguinte chega.
  const beforeMore = (await pager.textContent()) ?? "";
  await more.click();
  await expect(pager).not.toHaveText(beforeMore);
  await expect(pager).toContainText(/Página [3-9]/);
  prices.push(...await loadedPages(pager, priceRows));
  expect(prices).toHaveLength(8);
  await more.click();
  await expect(rows(page).first()).toContainText("Anel de prata");
  prices.push(...await loadedPages(pager, priceRows));
  expect(prices).toHaveLength(9);
  await expect(more).toHaveCount(0);
  const numbers = prices.map((text) => Number(text.replace(/\D/g, "")));
  expect(numbers).toEqual([...numbers].toSorted((a, b) => a - b));
  await expectNoHorizontalOverflow(page);
});

test("vender: inventário com equipados desabilitados e anúncio duplicado explicado", async ({ page }) => {
  const { state } = marketFixture();
  await mockApi(page, state);
  await openMarket(page, "?aba=vender");
  const main = page.getByRole("main");

  const gear = main.getByRole("list", { name: "Equipamentos do inventário" });
  const sword = gear.locator(":scope > li").filter({ hasText: "Espada de treino" });
  await seekMarketRow(marketPager(page, "Paginação dos itens para vender"), sword);
  await expect(sword.getByTestId("equipped-hint")).toContainText("Desequipe antes de anunciar.");
  await expect(sword.getByRole("button", { name: /Anunciar/ })).toBeDisabled();
  await expect(await seekSell(page, "Maça de acólito")).toBeEnabled();

  // D-324: item empilhável com anúncio ativo ou vencido não recolhido não pode ser anunciado de novo.
  const stacks = main.getByRole("list", { name: "Itens empilháveis do inventário" });
  await expect(await seekSell(page, "Pele de lobo")).toBeDisabled();
  await expect(stacks.locator(":scope > li").filter({ hasText: "Pele de lobo" }).getByTestId("listed-hint")).toContainText("Cancele ou recolha");
  await expect(await seekSell(page, "Poção de vida menor")).toBeDisabled();
  await expect(await seekSell(page, "Presa de javali")).toBeEnabled();
  await expectNoHorizontalOverflow(page);
  await capture(page, "87-mercado-vender");

  await main.getByRole("radiogroup", { name: "Filtrar itens para vender" }).getByText("Equipamentos", { exact: true }).click();
  await expect(stacks).toHaveCount(0);
});

test("vender: a busca encontra uma peça sem acentos e mantém o bloqueio de anúncio duplicado", async ({ page }) => {
  const { state } = marketFixture();
  await mockApi(page, state);
  await openMarket(page, "?aba=vender");
  const query = page.getByRole("searchbox", { name: "Buscar no inventário" });
  await query.fill("pocao");
  await expect(page.getByRole("button", { name: "Anunciar: Poção de vida menor" })).toBeDisabled();
  await query.fill("javali");
  await page.getByRole("button", { name: "Anunciar: Presa de javali" }).click();
  await expect(page.getByRole("dialog", { name: "Anunciar: Presa de javali" })).toBeVisible();
});

test("vender: paginação une equipamentos e pilhas, preserva a seleção e reinicia ao filtrar", async ({ page }) => {
  const { state } = marketFixture();
  state.inventory = { ...state.inventory, stacks: [
    ...state.inventory.stacks,
    // O tamanho da página acompanha a altura: os itens precisam passar de uma página em qualquer largura.
    ...Array.from({ length: 40 }, (_, index) => ({ itemId: `material-teste-${index + 1}`, quantity: "2" })),
  ] };
  await mockApi(page, state);
  await openMarket(page, "?aba=vender");
  const main = page.getByRole("main");
  const pager = main.getByRole("navigation", { name: "Paginação dos itens para vender" });
  const buttons = main.getByRole("button", { name: /^Anunciar:/ });
  const total = await loadedPages(pager, buttons);
  expect(total).toHaveLength(48);
  await (await seekSell(page, "Presa de javali")).click();
  const dialog = page.getByRole("dialog", { name: "Anunciar: Presa de javali" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await pager.getByRole("button", { name: /anterior/i }).click();
  await main.getByRole("radiogroup", { name: "Filtrar itens para vender" }).getByText("Materiais", { exact: true }).click();
  await expect(buttons.first()).toHaveAccessibleName("Anunciar: Material teste 1");
  await expect(pager.getByRole("button", { name: /anterior/i })).toBeDisabled();
  // A criação remove a pilha inteira da Bolsa e leva a Meus anúncios.
  await main.getByRole("radiogroup", { name: "Filtrar itens para vender" }).getByText("Tudo", { exact: true }).click();
  await (await seekSell(page, "Presa de javali")).click();
  await dialog.getByLabel("Quantidade a anunciar").fill("14");
  await dialog.getByLabel("Preço por unidade").fill("7");
  await dialog.getByRole("button", { name: "Anunciar", exact: true }).click();
  await expect(page).toHaveURL(/aba=anuncios/);
  await main.getByRole("tab", { name: "Vender", exact: true }).click();
  await expect(pager).toContainText("Página 1 de");
  expect(await loadedPages(pager, buttons)).toHaveLength(47);
  await expect(pager.getByRole("button", { name: /próxima/i })).toBeDisabled();
  await expect(main.getByRole("button", { name: "Anunciar: Presa de javali" })).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
});

test("vender: prévia de taxa e líquido, referências, duração e criação de pilha", async ({ page }) => {
  const { state, mock } = marketFixture();
  await mockApi(page, state);
  await openMarket(page, "?aba=vender");
  await (await seekSell(page, "Presa de javali")).click();

  const dialog = page.getByRole("dialog", { name: "Anunciar: Presa de javali" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByTestId("listing-total")).toHaveText("—");
  await expect(dialog.getByRole("button", { name: "Anunciar", exact: true })).toBeDisabled();
  // Referências: menor preço ativo (de outro jogador) e o que o Mercador paga.
  await dialog.getByRole("radiogroup", { name: "Seção do anúncio" }).getByText("Referências").click();
  await expect(dialog.getByTestId("listing-lowest")).toContainText("4 de ouro cada");
  await expect(dialog.getByTestId("listing-merchant")).toContainText("3 de ouro cada");

  await dialog.getByRole("button", { name: "Ver oferta" }).click();
  await dialog.getByLabel("Quantidade a anunciar").fill("15");
  await expect(dialog.getByText("Informe uma quantidade de 1 a 14.")).toBeVisible();
  await dialog.getByLabel("Quantidade a anunciar").fill("10");
  await dialog.getByLabel("Preço por unidade").fill("7");
  // 10 × 7 = 70; taxa ceil(70 × 5%) = 4; líquido 66.
  await expect(dialog.getByTestId("listing-total")).toHaveText("70 de ouro");
  await expect(dialog.getByTestId("listing-fee")).toHaveText("4 de ouro");
  await expect(dialog.getByTestId("listing-net")).toHaveText("66 de ouro");
  await expect(dialog.getByText("Taxa de 5% (estimativa)")).toBeVisible();
  await expect(dialog.getByTestId("listing-below-merchant")).toHaveCount(0);

  // Líquido abaixo do que o Mercador paga: 10 × 2 = 20, taxa 1, líquido 19 contra 30.
  await dialog.getByLabel("Preço por unidade").fill("2");
  await expect(dialog.getByTestId("listing-net")).toHaveText("19 de ouro");
  await expect(dialog.getByTestId("listing-below-merchant")).toContainText("o Mercador paga mais (30)");
  await capture(page, "88-mercado-anunciar-aviso");

  // Total acima do limite de armazenamento.
  await dialog.getByLabel("Preço por unidade").fill("999999999999999999");
  await expect(dialog.getByText("O valor total do anúncio excede o limite permitido.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Anunciar", exact: true })).toBeDisabled();

  await dialog.getByLabel("Preço por unidade").fill("7");
  await dialog.getByRole("radiogroup", { name: "Duração do anúncio" }).getByText("7 dias", { exact: true }).click();
  await capture(page, "89-mercado-anunciar-dialogo");
  await dialog.getByRole("button", { name: "Anunciar", exact: true }).click();
  await expect(dialog).toBeHidden();

  expect(lastBody(mock, "/listings")).toEqual({ kind: "stack", itemId: "boar-tusk", quantity: "10", unitPriceGold: "7", durationMs: 604_800_000 });
  expect(mock.requests.at(-1)?.key).toMatch(/^[0-9a-f-]{36}$/);
  // Depois de criado, a tela de Meus anúncios mostra os valores gravados pelo servidor.
  await expect(page).toHaveURL(/aba=anuncios/);
  await expect(page.getByTestId("market-notice")).toContainText(
    "Anúncio criado: 10 × Presa de javali a 7 de ouro cada, por 7 dias. Taxa de 5%: 4 de ouro. Você recebe 66 de ouro se vender tudo.",
  );
  const created = page.getByRole("list", { name: "Seus anúncios" }).locator(":scope > li").filter({ hasText: "Presa de javali" });
  await seekMarketRow(marketPager(page, "Páginas: Seus anúncios"), created);
  await expect(created.getByTestId("listing-status")).toHaveText("Ativo");
  await expect(created.getByTestId("listing-full-net")).toHaveText("66");
  expect(state.inventory.stacks.find(({ itemId }) => itemId === "boar-tusk")?.quantity).toBe("4");
  await expectNoHorizontalOverflow(page);
});

test("vender: equipamento livre, 1 dia, e conflito de anúncio duplicado (409)", async ({ page }) => {
  const { state, mock } = marketFixture();
  await mockApi(page, state);
  await openMarket(page, "?aba=vender");

  await (await seekSell(page, "Maça de acólito")).click();
  const dialog = page.getByRole("dialog", { name: "Anunciar: Maça de acólito" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByLabel("Quantidade a anunciar")).toHaveCount(0);
  await dialog.getByRole("radiogroup", { name: "Seção do anúncio" }).getByText("Referências").click();
  await expect(dialog.getByTestId("listing-merchant")).toContainText("por este item");
  await dialog.getByRole("button", { name: "Ver oferta" }).click();
  await dialog.getByLabel("Preço por unidade").fill("100");
  await dialog.getByRole("radiogroup", { name: "Duração do anúncio" }).getByText("1 dia", { exact: true }).click();
  await expect(dialog.getByTestId("listing-fee")).toHaveText("5 de ouro");
  await expect(dialog.getByTestId("listing-net")).toHaveText("95 de ouro");
  await dialog.getByRole("button", { name: "Anunciar", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(lastBody(mock, "/listings")).toEqual({ kind: "equipment", equipmentId: ids.mace, unitPriceGold: "100", durationMs: 86_400_000 });
  await expect(page).toHaveURL(/aba=anuncios/);
  await expect(page.getByTestId("market-notice")).toContainText("Anúncio criado: 1 × Maça de acólito a 100 de ouro cada, por 1 dia.");
  expect(state.inventory.equipment.some(({ id }) => id === ids.mace)).toBe(false);

  // O servidor já tem um anúncio da pilha que a tela não conhecia: 409 com a mensagem do servidor, sem fechar o diálogo.
  mock.hiddenDuplicates = ["boar-tusk"];
  await page.getByRole("tab", { name: "Vender" }).click();
  await (await seekSell(page, "Presa de javali")).click();
  const duplicate = page.getByRole("dialog", { name: "Anunciar: Presa de javali" });
  await duplicate.getByLabel("Preço por unidade").fill("5");
  await duplicate.getByRole("button", { name: "Anunciar", exact: true }).click();
  await expect(duplicate.getByTestId("listing-failure")).toHaveText(
    "Já existe um anúncio deste item. Cancele ou recolha o anúncio atual antes de anunciar de novo.",
  );
  await expect(duplicate).toBeVisible();
  expect(state.inventory.stacks.find(({ itemId }) => itemId === "boar-tusk")?.quantity).toBe("14");
  await expectAdaptiveDialog(page, duplicate);
  await capture(page, "90-mercado-anunciar-duplicado");
});

test("meus anúncios: status, cancelar devolve o restante e recolher o vencido", async ({ page }) => {
  const { state, refs } = marketFixture();
  await mockApi(page, state);
  await openMarket(page, "?aba=anuncios");
  const main = page.getByRole("main");
  const list = main.getByRole("list", { name: "Seus anúncios" });
  const pager = marketPager(page, "Páginas: Seus anúncios");

  // Abertos primeiro (ativo e vencido), depois os encerrados.
  const statuses = await loadedPages(pager, list.getByTestId("listing-status"));
  expect(statuses.map((text) => text.trim()).toSorted()).toEqual(
    ["Ativo", "Cancelado", "Expirado, aguardando recolhimento", "Vendido"].toSorted(),
  );
  expect(statuses.slice(0, 2).map((text) => text.trim()).toSorted()).toEqual(["Ativo", "Expirado, aguardando recolhimento"].toSorted());

  const active = page.locator(`[data-listing="${refs.potion.listing.id}"]`);
  await seekMarketRow(pager, active);
  await expect(active).toContainText("Poção de vida menor");
  await active.getByRole("button", { name: "Valores e taxas do anúncio" }).click();
  await expect(active.getByTestId("listing-sold")).toHaveText("0");
  await expect(active.getByTestId("listing-remaining")).toHaveText("4");
  await expect(active.getByTestId("listing-full-total")).toHaveText("48");
  await expect(active.getByTestId("listing-full-fee")).toHaveText("3");
  await expect(active.getByTestId("listing-full-net")).toHaveText("45");
  await expect(active).toContainText("Taxa fixada");
  await expect(active).toContainText("5%");
  await page.keyboard.press("Escape");
  await expect(active).toContainText("Expira em");
  const sold = page.locator(`[data-listing="${refs.soldOwn.listing.id}"]`);
  await seekMarketRow(pager, sold);
  await sold.getByRole("button", { name: "Valores e taxas do anúncio" }).click();
  await expect(sold.getByTestId("listing-sold")).toHaveText("8");
  await page.keyboard.press("Escape");
  await expect(sold.getByRole("button", { name: /Cancelar|Recolher/ })).toHaveCount(0);
  const cancelled = page.locator(`[data-listing="${refs.cancelledOwn.listing.id}"]`);
  await seekMarketRow(pager, cancelled);
  await cancelled.getByRole("button", { name: "Valores e taxas do anúncio" }).click();
  await expect(cancelled).toContainText("Devolvido");
  await page.keyboard.press("Escape");
  await expectNoHorizontalOverflow(page);
  await capture(page, "91-mercado-meus-anuncios");

  // Cancelar: confirma, explica a devolução e devolve o restante ao inventário.
  await seekMarketRow(pager, active);
  await active.getByRole("button", { name: "Cancelar" }).click();
  const cancel = page.getByRole("dialog", { name: "Cancelar anúncio" });
  await expectAdaptiveDialog(page, cancel);
  await expect(cancel).toContainText("4 unidades");
  await expect(cancel).toContainText("voltam ao seu inventário");
  await capture(page, "92-mercado-cancelar-dialogo");
  await cancel.getByRole("button", { name: "Voltar" }).click();
  await expect(cancel).toBeHidden();
  expect(state.inventory.stacks.find(({ itemId }) => itemId === "minor-health-potion")?.quantity).toBe("6");
  await active.getByRole("button", { name: "Cancelar" }).click();
  await page.getByRole("dialog", { name: "Cancelar anúncio" }).getByRole("button", { name: "Cancelar anúncio" }).click();
  await expect(cancel).toBeHidden();
  await expect(page.getByTestId("market-notice")).toContainText("Anúncio cancelado: 4 × Poção de vida menor voltou ao seu inventário.");
  await seekMarketRow(pager, active);
  await expect(active.getByTestId("listing-status")).toHaveText("Cancelado");
  expect(state.inventory.stacks.find(({ itemId }) => itemId === "minor-health-potion")?.quantity).toBe("10");

  // Recolher o vencido: o aviso some junto com a pendência.
  const expired = page.locator(`[data-listing="${refs.expiredOwn.listing.id}"]`);
  await seekMarketRow(pager, expired);
  await expect(expired.getByTestId("listing-status")).toHaveText("Expirado, aguardando recolhimento");
  await expect(main.getByTestId("expired-banner")).toBeVisible();
  await expired.getByRole("button", { name: "Recolher" }).click();
  const reclaim = page.getByRole("dialog", { name: "Recolher anúncio" });
  await expectAdaptiveDialog(page, reclaim);
  await expect(reclaim).toContainText("O prazo deste anúncio acabou");
  await reclaim.getByRole("button", { name: "Recolher anúncio" }).click();
  await expect(reclaim).toBeHidden();
  await expect(page.getByTestId("market-notice")).toContainText("Anúncio recolhido: 5 × Pele de lobo voltou ao seu inventário.");
  await seekMarketRow(pager, expired);
  await expect(expired.getByTestId("listing-status")).toHaveText("Recolhido");
  await expect(main.getByTestId("expired-banner")).toHaveCount(0);
  expect(state.inventory.stacks.find(({ itemId }) => itemId === "wolf-pelt")?.quantity).toBe("8");
  await expectNoHorizontalOverflow(page);

  // Depois do recolhimento a pilha pode ser anunciada de novo.
  await page.getByRole("tab", { name: "Vender" }).click();
  await expect(await seekSell(page, "Pele de lobo")).toBeEnabled();
});

test("meus anúncios: cancelar um anúncio já encerrado (409) relê a lista", async ({ page }) => {
  const { state, refs } = marketFixture();
  await mockApi(page, state);
  await openMarket(page, "?aba=anuncios");
  const active = page.locator(`[data-listing="${refs.potion.listing.id}"]`);
  const pager = marketPager(page, "Páginas: Seus anúncios");
  await seekMarketRow(pager, active);
  await active.getByRole("button", { name: "Cancelar" }).click();
  // Vendido por completo por outra conta enquanto o diálogo estava aberto.
  refs.potion.listing = { ...refs.potion.listing, status: "sold", quantityRemaining: "0", quantitySold: "4", closedAt: new Date().toISOString() };
  const dialog = page.getByRole("dialog", { name: "Cancelar anúncio" });
  await dialog.getByRole("button", { name: "Cancelar anúncio" }).click();
  await expect(dialog.getByTestId("cancel-failure")).toHaveText("Este anúncio já foi encerrado.");
  await dialog.getByRole("button", { name: "Voltar" }).click();
  await seekMarketRow(pager, active);
  await expect(active.getByTestId("listing-status")).toHaveText("Vendido");
  await expect(active.getByRole("button", { name: /Cancelar|Recolher/ })).toHaveCount(0);
});

test("histórico: compras e vendas com contraparte, totais e taxa", async ({ page }) => {
  const { state, mock } = marketFixture();
  mock.pageSize = 3;
  const base = {
    listingId: "019ad4aa-0000-7000-8000-000000000001", createdAt: "2026-12-03T15:20:00.000Z", kind: "stack" as const, equipment: null,
  };
  mock.trades = [
    { ...base, id: "019ad430-0000-7000-8000-000000000101", role: "seller", counterparty: { username: "Cacador_Ze" }, itemId: "boar-tusk",
      quantity: "10", unitPriceGold: "7", totalGold: "70", feeGold: "4", netGold: "66" },
    { ...base, id: "019ad430-0000-7000-8000-000000000102", role: "buyer", counterparty: { username: "Mercador_Bia" }, itemId: "wolf-pelt",
      quantity: "5", unitPriceGold: "5", totalGold: "25", feeGold: "2", netGold: "23" },
    { ...base, id: "019ad430-0000-7000-8000-000000000103", role: "buyer", counterparty: { username: "Ferreira_Ana" }, kind: "equipment",
      itemId: null, equipment: { definitionId: "iron-cap", rarity: "uncommon", enhancementLevel: 2 }, quantity: "1", unitPriceGold: "250",
      totalGold: "250", feeGold: "13", netGold: "237" },
    { ...base, id: "019ad430-0000-7000-8000-000000000104", role: "seller", counterparty: { username: "Ferreira_Ana" }, kind: "equipment",
      itemId: null, equipment: { definitionId: "silver-ring", rarity: "epic", enhancementLevel: 10 }, quantity: "1", unitPriceGold: "1500",
      totalGold: "1500", feeGold: "75", netGold: "1425" },
  ];
  await mockApi(page, state);
  await openMarket(page, "?aba=historico");
  const list = page.getByRole("main").getByRole("list", { name: "Histórico de negociações" });
  const pager = marketPager(page, "Páginas: Histórico de negociações");

  const sale = list.locator(":scope > li").filter({ hasText: "Presa de javali" });
  await expect(sale).toContainText("Presa de javali");
  await expect(sale.getByTestId("trade-counterparty")).toHaveText("Cacador_Ze");
  await expect(sale).toContainText("Comprador");
  await expect(sale).toContainText("10 × 7");
  await expect(sale.getByTestId("trade-fee")).toHaveText("4");
  await expect(sale.getByTestId("trade-net")).toHaveText("66");
  const purchase = list.locator(":scope > li").filter({ hasText: "Pele de lobo" });
  await seekMarketRow(pager, purchase);
  await expect(purchase).toContainText("Vendedor");
  await expect(purchase.getByTestId("trade-total")).toHaveText("25");
  await expect(purchase.getByTestId("trade-net")).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await capture(page, "93-mercado-historico");

  const next = pager.getByRole("button", { name: /próxima/i });
  while (await next.count() && await next.isEnabled()) await next.click();
  await page.getByRole("button", { name: "Carregar mais" }).click();
  const silver = list.locator(":scope > li").filter({ hasText: "Anel de prata" });
  await seekMarketRow(pager, silver);
  await expect(silver.getByText("+10", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Carregar mais" })).toHaveCount(0);

  const filter = page.getByRole("radiogroup", { name: "Compras ou vendas" });
  await filter.getByText("Compras", { exact: true }).click();
  await expect(list.getByTestId("trade-net")).toHaveCount(0);
  expect(await loadedPages(pager, list.locator('[data-role="buyer"]'))).toHaveLength(2);
  await filter.getByText("Vendas", { exact: true }).click();
  await expect(list.getByTestId("trade-total")).toHaveCount(0);
  expect(await loadedPages(pager, list.locator('[data-role="seller"]'))).toHaveLength(2);
  await expectNoHorizontalOverflow(page);
});

test("inventário: ação Anunciar no diálogo do item abre o anúncio", async ({ page }) => {
  const { state, mock } = marketFixture();
  await mockApi(page, state);
  await page.goto("/inventario");

  // Equipado: desabilitado, com a dica.
  await page.getByRole("button", { name: /Espada de treino.*Com Guerreiro/ }).click();
  const equipped = page.getByRole("dialog", { name: "Espada de treino" });
  await expectAdaptiveDialog(page, equipped);
  await expect(equipped.getByTestId("item-announce-hint")).toHaveText("Desequipe antes de anunciar.");
  await expect(equipped.getByRole("button", { name: "Anunciar no Mercado" })).toBeDisabled();
  await page.keyboard.press("Escape");

  // Livre: abre o diálogo de anúncio e, ao criar, segue para Meus anúncios.
  await page.getByRole("button", { name: /Botas de treino.*livre/ }).click();
  const item = page.getByRole("dialog", { name: "Botas de treino" });
  await expectAdaptiveDialog(page, item);
  await capture(page, "94-inventario-anunciar");
  await item.getByRole("button", { name: "Anunciar no Mercado" }).click();
  const listing = page.getByRole("dialog", { name: "Anunciar: Botas de treino" });
  await expectAdaptiveDialog(page, listing);
  await listing.getByLabel("Preço por unidade").fill("60");
  await listing.getByRole("button", { name: "Anunciar", exact: true }).click();
  await expect(page).toHaveURL(/\/mercado\?aba=anuncios$/);
  expect(lastBody(mock, "/listings")).toMatchObject({ kind: "equipment", equipmentId: ids.bootsSpare, unitPriceGold: "60", durationMs: 259_200_000 });
  await expect(page.getByTestId("market-notice")).toContainText("Anúncio criado: 1 × Botas de treino a 60 de ouro cada, por 3 dias.");
  await expectNoHorizontalOverflow(page);

  // Pilha com anúncio ativo: explicação e botão desabilitado.
  await page.goto("/inventario");
  await page.getByRole("button", { name: /Poção de vida menor/ }).click();
  const stack = page.getByRole("dialog", { name: "Poção de vida menor" });
  await expect(stack.getByTestId("item-announce-hint")).toContainText("Você já tem um anúncio deste item.");
  await expect(stack.getByRole("button", { name: "Anunciar no Mercado" })).toBeDisabled();
  await page.keyboard.press("Escape");

  // Pilha livre.
  await page.getByRole("button", { name: /Presa de javali/ }).click();
  const free = page.getByRole("dialog", { name: "Presa de javali" });
  await expect(free.getByRole("button", { name: "Anunciar no Mercado" })).toBeEnabled();
});
