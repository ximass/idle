import { professionCatalog } from "@medieval-rpg/contracts";
import { expect, type Page, test } from "@playwright/test";
import { capture, expectNoHorizontalOverflow, panelOf } from "./helpers";
import { ids, mockApi, type MockState, populatedState } from "./mock-api";
import { catalogFor, emptyProfessionsMock } from "./professions-fixture";

function craftingState(stacks: readonly { itemId: string; quantity: string }[] = [], gold?: string): MockState {
  const state = populatedState();
  state.professions = emptyProfessionsMock();
  state.inventory = { ...state.inventory, gold: gold ?? state.inventory.gold, stacks: [...state.inventory.stacks, ...stacks] };
  return state;
}

async function openCrafting(page: Page, state: MockState): Promise<void> {
  await mockApi(page, state);
  await page.goto(`/profissoes?personagem=${ids.warrior}&aba=fabricacao`);
}

test("Fabricar abre a revisão e desistir não deixa resíduo; a fila composta é preservada", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openCrafting(page, craftingState([{ itemId: "copper-ore", quantity: "60" }]));
  const main = panelOf(page);
  const add = main.getByRole("button", { name: "Adicionar à fila: Fundir lingote de cobre" });
  const quantity = main.getByRole("spinbutton", { name: "Quantidade" });
  await expect(add).toBeEnabled();
  const shot = async (name: string) => {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath(`${name}.png`), animations: "disabled" });
  };
  await shot("catalogo");

  await quantity.fill("10");
  await main.getByRole("button", { name: "Fabricar 10" }).click();
  const dialog = page.getByRole("dialog", { name: "Fila de fabricação" });
  await expect(dialog.getByRole("button", { name: "Iniciar fabricação" })).toBeEnabled();
  await expect(dialog.getByRole("list", { name: "Insumos reservados" })).toContainText("Minério de cobrePrecisa de 30, disponível 60.");
  await expect(dialog.getByRole("heading", { name: "Fundir lingote de cobre" })).toBeVisible();
  await shot("revisao");
  await dialog.getByRole("button", { name: "Voltar às receitas" }).click();
  await expect(dialog).toBeHidden();
  await expect(main.getByText(/Na fila/)).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Abrir fila" })).toHaveCount(0);
  await expect(quantity).toHaveValue("10");

  // Esc também é desistir sem iniciar.
  await main.getByRole("button", { name: "Fabricar 10" }).click();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(main.getByRole("button", { name: "Abrir fila" })).toHaveCount(0);

  // Acumular: duas adições de 10, e a fila sobrevive a abrir e voltar.
  await add.click();
  await add.click();
  await expect(main.getByText("Na fila: 20 unidades")).toBeVisible();
  await expect(main.getByRole("button", { name: /^Fabricar \d/ })).toHaveCount(0);
  await shot("fila-montada");
  await main.getByRole("button", { name: "Abrir fila" }).click();
  await expect(dialog.getByRole("button", { name: "Revisar reserva" })).toBeVisible();
  await expect(dialog.getByLabel("Unidades: Fundir lingote de cobre")).toHaveValue("20");
  await shot("fila");
  await dialog.getByRole("button", { name: "Voltar às receitas" }).click();
  await expect(main.getByText("Na fila: 20 unidades")).toBeVisible();
});

test("quantidade: passos, Máx. por estoque descontada a fila, e o que falta em destaque", async ({ page }) => {
  await openCrafting(page, craftingState([{ itemId: "copper-ore", quantity: "32" }]));
  const main = panelOf(page);
  const quantity = main.getByRole("spinbutton", { name: "Quantidade" });
  const ingredients = main.getByRole("list", { name: "Insumos" });
  const max = main.getByRole("button", { name: "Máximo de unidades" });

  await expect(quantity).toHaveValue("1");
  await expect(main.getByRole("button", { name: "Menos uma unidade" })).toBeDisabled();
  await main.getByRole("button", { name: "Mais uma unidade" }).click();
  await main.getByRole("button", { name: "Mais dez unidades" }).click();
  await expect(quantity).toHaveValue("12");
  await expect(main.getByRole("button", { name: "Fabricar 12" })).toBeVisible();
  await expect(ingredients).toContainText(/Minério de cobre ×36\s*\(tem 32\)\s*Faltam 4/);
  await expect(main.getByText("4 min", { exact: true })).toBeVisible();
  await expect(main.getByText("60 XP", { exact: true })).toBeVisible();
  await capture(page, "69-fabricacao-falta");

  await max.click();
  await expect(quantity).toHaveValue("10");
  await expect(ingredients).toContainText(/×30\s*\(tem 32\)/);
  await expect(ingredients.getByText(/Faltam/)).toHaveCount(0);
  await main.getByRole("button", { name: "Menos uma unidade" }).click();
  await expect(quantity).toHaveValue("9");

  // Com 4 unidades na fila, 12 minérios já estão comprometidos: cabem mais 6.
  await quantity.fill("4");
  await main.getByRole("button", { name: "Adicionar à fila: Fundir lingote de cobre" }).click();
  await max.click();
  await expect(quantity).toHaveValue("6");
  await expect(ingredients).toContainText(/Minério de cobre ×18\s*\(tem 32, 12 na fila\)/);
  await expect(ingredients.getByText(/Faltam/)).toHaveCount(0);
  await quantity.fill("7");
  await expect(ingredients).toContainText("Faltam 1");

  // O campo não aceita menos de 1 nem mais que o teto por entrada da fila.
  await quantity.fill("0");
  await quantity.press("Tab");
  await expect(quantity).toHaveValue("1");
  await quantity.fill("999999");
  await quantity.press("Tab");
  await expect(quantity).toHaveValue("43200");
});

test("Máx. respeita o ouro da conta e o limite de 12 horas", async ({ page }) => {
  await openCrafting(page, craftingState([{ itemId: "silverleaf", quantity: "900000" }, { itemId: "copper-ore", quantity: "900000" }], "9"));
  const main = panelOf(page);
  const recipes = main.getByLabel("Receita de fabricação");
  const quantity = main.getByRole("spinbutton", { name: "Quantidade" });
  await recipes.selectOption("brew-minor-health-potion");
  await main.getByRole("button", { name: "Máximo de unidades" }).click();
  await expect(quantity).toHaveValue("4");
  await main.getByRole("button", { name: "Mais uma unidade" }).click();
  await expect(main.getByText("10, faltam 1")).toBeVisible();

  // Sem custo em ouro e com estoque de sobra, o teto é o tempo: 12 h a 20 s por unidade.
  await recipes.selectOption("smelt-copper-ingot");
  await expect(quantity).toHaveValue("1");
  await main.getByRole("button", { name: "Máximo de unidades" }).click();
  await expect(quantity).toHaveValue("2160");
  await main.getByRole("button", { name: "Mais uma unidade" }).click();
  await expect(main.getByText(/passa de 12 h/)).toBeVisible();
});

test("receitas: situação nas opções, escolha inicial com insumos e escolha do jogador mantida", async ({ page }) => {
  const state = craftingState([{ itemId: "silverleaf", quantity: "9" }]);
  await openCrafting(page, state);
  const main = panelOf(page);
  const recipes = main.getByLabel("Receita de fabricação");
  // A primeira fabricável com insumos, e não a primeira da lista.
  await expect(recipes).toHaveValue("brew-minor-health-potion");
  const option = (name: string) => recipes.getByRole("option", { name, exact: true });
  await expect(option("Preparar poção de vida menor · disponível")).toHaveCount(1);
  await expect(option("Fundir lingote de cobre · faltam insumos")).toHaveCount(1);
  await expect(option("Fundir lingote de ferro · nível insuficiente")).toHaveCount(0);
  await expect(option("Fundir lingote de ferro · desconhecida")).toHaveCount(1);
  await expect(main.getByRole("button", { name: "Máximo de unidades" })).toBeEnabled();

  await recipes.selectOption("saw-pine-plank");
  await expect(main.getByRole("button", { name: "Máximo de unidades" })).toBeDisabled();
  state.inventory = { ...state.inventory, stacks: [...state.inventory.stacks, { itemId: "copper-ore", quantity: "30" }] };
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(option("Fundir lingote de cobre · disponível")).toHaveCount(1);
  await expect(recipes).toHaveValue("saw-pine-plank");

  // Receita vendida na Capital: no lugar das ações, o caminho até o vendedor.
  await recipes.selectOption("forge-iron-cap");
  await expect(main.getByRole("link", { name: "Ir ao Vendedor de receitas" })).toBeVisible();
  await expect(main.getByRole("button", { name: /^Adicionar à fila/ })).toHaveCount(0);
});

test("filtros ficam recolhidos com indicação, e as regras da fila em uma ajuda", async ({ page }) => {
  await openCrafting(page, craftingState());
  const main = panelOf(page);
  await expect(main.getByRole("radiogroup")).toHaveCount(0);
  await main.getByRole("button", { name: "Filtros", exact: true }).click();
  const filters = page.getByRole("dialog", { name: "Filtros de receitas" });
  await filters.getByRole("radiogroup", { name: "Filtrar receitas por profissão" }).getByText("Costura", { exact: true }).click();
  await filters.getByRole("button", { name: "Ver receitas" }).click();
  await expect(main.getByRole("button", { name: "Filtros (1)" })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Tecer tecido de linho" })).toBeVisible();
  await main.getByRole("button", { name: "Filtros (1)" }).click();
  await filters.getByRole("button", { name: "Limpar filtros" }).click();
  await filters.getByRole("button", { name: "Ver receitas" }).click();
  await expect(main.getByRole("button", { name: "Filtros", exact: true })).toBeVisible();

  await main.getByRole("button", { name: "Regras da fila" }).click();
  await expect(page.getByRole("dialog", { name: "Regras da fila" })).toContainText("fabrique o refino e o produto final em filas separadas");
});

test("fila iniciada não reaparece montada depois de encerrar a fabricação", async ({ page }) => {
  await openCrafting(page, craftingState([{ itemId: "copper-ore", quantity: "30" }]));
  const main = panelOf(page);
  await main.getByRole("button", { name: "Adicionar à fila: Fundir lingote de cobre" }).click();
  await main.getByRole("button", { name: "Abrir fila" }).click();
  const dialog = page.getByRole("dialog", { name: "Fila de fabricação" });
  await dialog.getByRole("button", { name: "Revisar reserva" }).click();
  await dialog.getByRole("button", { name: "Iniciar fabricação" }).click();
  await expect(main.getByRole("heading", { name: /^Fabricando/ })).toBeVisible();
  await main.getByRole("button", { name: "Parar fabricação" }).click();
  await page.getByRole("dialog", { name: "Parar a fabricação?" }).getByRole("button", { name: "Parar fabricação" }).click();
  await expect(main.getByRole("heading", { name: "Última atividade" })).toBeVisible();
  await main.getByLabel("Seção de profissões").selectOption("catalog");
  await expect(main.getByRole("heading", { name: "Fundir lingote de cobre" })).toBeVisible();
  await expect(main.getByRole("button", { name: "Abrir fila" })).toHaveCount(0);
});

test("seletor de personagem mostra quem está livre e preserva a URL", async ({ page }) => {
  await openCrafting(page, craftingState());
  const heroes = panelOf(page).getByRole("group", { name: "Personagem" });
  await heroes.getByRole("button", { name: "Mago livre" }).click();
  await expect(page).toHaveURL(new RegExp(`personagem=${ids.mage}`));
  await expect(page).toHaveURL(/aba=fabricacao/);
  await expect(heroes.getByRole("button", { name: "Mago livre" })).toHaveAttribute("aria-pressed", "true");
});

test("fabricação e coleta cabem no painel sem rolagem", async ({ page }, info) => {
  // O desktop baixo não é o tamanho padrão do projeto.
  if (info.project.name === "desktop-1280") await page.setViewportSize({ width: 1280, height: 620 });
  const state = craftingState([{ itemId: "copper-ore", quantity: "4" }]);
  await openCrafting(page, state);
  const main = panelOf(page);
  const recipes = main.getByLabel("Receita de fabricação");
  async function fits(name: string) {
    await expectNoHorizontalOverflow(page);
    await page.evaluate(() => document.fonts.ready);
    const over = await main.evaluate((element) => element.scrollHeight - element.clientHeight);
    await page.screenshot({ path: info.outputPath(`${name}.png`), animations: "disabled" });
    expect.soft(over, name).toBeLessThanOrEqual(1);
  }
  await expect(recipes).toHaveValue("smelt-copper-ingot");
  await fits("fabricacao");
  for (const id of ["brew-minor-health-potion", "forge-iron-greaves", "forge-iron-cap", "craft-wooden-shield"]) {
    await recipes.selectOption(id);
    await fits(id);
  }
  // Fila montada e insumos em falta somam linhas ao cartão.
  await recipes.selectOption("smelt-copper-ingot");
  await main.getByRole("spinbutton", { name: "Quantidade" }).fill("12");
  await main.getByRole("button", { name: "Adicionar à fila: Fundir lingote de cobre" }).click();
  await fits("com-fila");
  await recipes.selectOption("forge-iron-cap");
  await fits("com-fila-vendida");

  // Pior caso do conteúdo atual: três insumos de nomes longos, ouro e fila montada.
  await page.route(/\/api\/professions$/, async (route) => {
    const catalog = professionCatalog.parse(catalogFor(state.professions ?? emptyProfessionsMock()));
    await route.fulfill({ json: { ...catalog, recipes: catalog.recipes.map((recipe) => recipe.id !== "brew-minor-health-potion" ? recipe : {
      ...recipe, goldCost: "150", ingredients: [
        { itemId: "ancient-tusk-fragment", quantity: 60 }, { itemId: "moonbloom-essence", quantity: 4 }, { itemId: "ironwood-plank", quantity: 2 },
      ],
    }) } });
  });
  await page.reload();
  await recipes.selectOption("brew-minor-health-potion");
  await fits("tres-insumos");
  await recipes.selectOption("smelt-copper-ingot");
  await main.getByRole("button", { name: "Adicionar à fila: Fundir lingote de cobre" }).click();
  await recipes.selectOption("brew-minor-health-potion");
  await expect(main.getByRole("list", { name: "Insumos" }).getByRole("listitem")).toHaveCount(3);
  // Em 320 × 640 o pior caso com números grandes pode usar a rolagem interna do painel.
  if (info.project.name !== "mobile-320") {
    await main.getByRole("spinbutton", { name: "Quantidade" }).fill("500");
    await fits("tres-insumos-com-fila");
  }

  await page.goto(`/profissoes?personagem=${ids.warrior}`);
  await expect(main.getByRole("button", { name: "Coletar: Veio de cobre" })).toBeVisible();
  await fits("coleta");
  await main.getByLabel("Local de coleta").selectOption("green-fields:iron-outcrop");
  await fits("coleta-bloqueada");
});
