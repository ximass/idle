import { offlineReport } from "@medieval-rpg/contracts";
import { expect, type Page, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow, isSheetLayout, panelOf } from "./helpers";
import { ids, mockApi, populatedState, runningActivity } from "./mock-api";
import { craftingActivity, emptyProfessionsMock, gatheringActivity } from "./professions-fixture";

const minute = 60_000;

function professionsState() {
  const state = populatedState();
  state.professions = emptyProfessionsMock();
  return state;
}

async function chooseCharacter(page: Page, name: string): Promise<void> {
  await page.getByRole("group", { name: "Personagem" }).getByRole("button", { name: new RegExp(`^${name}`) }).click();
}

/** Escolhe um filtro de receitas na janela "Filtros" e volta ao cartão. */
async function filterRecipes(page: Page, group: "profissão" | "disponibilidade", option: string): Promise<void> {
  await page.getByRole("button", { name: /^Filtros/ }).click();
  const dialog = page.getByRole("dialog", { name: "Filtros de receitas" });
  await dialog.getByRole("radiogroup", { name: `Filtrar receitas por ${group}` }).getByText(option, { exact: true }).click();
  await dialog.getByRole("button", { name: "Ver receitas" }).click();
  await expect(dialog).toBeHidden();
}

test("profissões: navegação, níveis individuais e filtros de coleta", async ({ page }) => {
  const state = professionsState();
  state.professions = { ...emptyProfessionsMock(), levels: { [ids.warrior]: { mining: { level: 3, into: 120 } } } };
  await mockApi(page, state);
  await page.goto("/");

  if (isSheetLayout(page)) {
    await page.getByRole("button", { name: "Mais" }).click();
    const more = page.getByRole("dialog", { name: "Mais" });
    await more.getByRole("link", { name: "Profissões" }).click();
  } else {
    await page.getByRole("navigation", { name: "Principal" }).filter({ visible: true }).getByRole("link", { name: "Profissões" }).click();
    await expect(page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Profissões" })).toHaveAttribute("aria-current", "page");
  }
  await expect(page).toHaveURL(/\/profissoes$/);
  await expect(page.getByRole("heading", { name: "Profissões", level: 1 })).toBeVisible();

  const main = panelOf(page);
  const chooser = main.getByRole("group", { name: "Personagem" });
  await expect(chooser.getByRole("button")).toHaveCount(2);
  await expect(chooser.getByRole("button", { name: "Guerreiro livre" })).toHaveAttribute("aria-pressed", "true");
  await expect(chooser.getByRole("button", { name: "Mago livre" })).toHaveAttribute("aria-pressed", "false");
  await main.getByLabel("Seção de profissões").selectOption("levels");
  await expect(main.getByRole("heading", { name: "Níveis de coleta" })).toBeVisible();
  await expect(main.getByRole("meter", { name: "Experiência em Mineração" })).toHaveAttribute("aria-valuenow", "120");
  await expect(main.getByRole("meter", { name: "Experiência em Mineração" })).toHaveAttribute("aria-valuemax", "215");
  await expect(main.getByRole("tabpanel").getByText("Nível 3", { exact: true })).toBeVisible();
  await expect(main.getByRole("meter")).toHaveCount(3);

  await main.getByLabel("Seção de profissões").selectOption("catalog");
  await expect(main.getByRole("button", { name: "Coletar: Veio de cobre" })).toBeEnabled();
  await expect(main.getByLabel("Local de coleta").getByRole("option", { name: "Veio de cobre · nível 1", exact: true })).toHaveCount(1);
  await expect(main.getByLabel("Local de coleta").getByRole("option", { name: "Afloramento de ferro · nível 5, bloqueado" })).toHaveCount(1);
  await main.getByLabel("Local de coleta").selectOption("green-fields:iron-outcrop");
  const iron = main.getByRole("button", { name: "Coletar: Afloramento de ferro" });
  await expect(iron).toBeDisabled();
  await expect(main.getByText("Requer Mineração 5 neste personagem.")).toBeVisible();
  await expect(main.getByText("15% de chance de +1× Minério de ferro")).toBeVisible();
  await expect(main.getByText("Campos Verdes").first()).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "60-profissoes-coleta");

  await main.getByLabel("Filtrar nós por profissão").selectOption({label:"Lenhador"});
  await expect(main.getByRole("button", { name: "Coletar: Pinheiral" })).toBeVisible();
  await expect(main.getByRole("button", { name: "Coletar: Veio de cobre" })).toHaveCount(0);
  await expectNoHorizontalOverflow(page);

  await chooseCharacter(page, "Mago");
  await expect(page).toHaveURL(new RegExp(`personagem=${ids.mage}`));
  await main.getByLabel("Seção de profissões").selectOption("party");
  await expect(main.getByRole("heading", { name: "Mago" })).toBeVisible();
  await expect(main.getByRole("tabpanel").getByText("Nível 3", { exact: true })).toHaveCount(0);
});

test("profissões: erro ao carregar o catálogo permite tentar de novo", async ({ page }) => {
  await mockApi(page, professionsState());
  let unavailable = true;
  await page.route(/\/api\/professions$/, (route) => unavailable ? route.fulfill({ status: 503 }) : route.fallback());
  await page.goto("/profissoes");
  const main = panelOf(page);
  await expect(main.getByRole("alert").filter({ hasText: "O servidor está indisponível" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  unavailable = false;
  await main.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(main.getByRole("button", { name: "Coletar: Veio de cobre" })).toBeVisible();
  await expect(main.getByRole("alert")).toHaveCount(0);
});

test("coleta: iniciar mostra o estado só depois da confirmação do servidor", async ({ page }) => {
  const state = professionsState();
  await mockApi(page, state);
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/api\/professions\/gathering$/, async (route) => {
    await gate;
    await route.fallback();
  });
  await page.goto(`/profissoes?personagem=${ids.warrior}`);
  const main = panelOf(page);
  const start = main.getByRole("button", { name: "Coletar: Veio de cobre" });
  await start.click();
  await expect(main.getByRole("button", { name: "Coletar: Veio de cobre" })).toContainText("Iniciando…");
  await expect(main.getByRole("heading", { name: /Coletando/ })).toHaveCount(0);
  expect(state.activities).toHaveLength(0);
  release?.();

  const heading = main.getByRole("heading", { name: "Coletando: Veio de cobre" });
  await expect(heading).toBeVisible();
  await expect(heading).toBeFocused();
  await expect(main.getByText("Em andamento", { exact: true })).toBeVisible();
  expect(state.activities.map(({ kind }) => kind)).toEqual(["gathering"]);
  await expect(main.getByRole("link", { name: "Ver último combate" })).toHaveCount(0);
  await expect(main.getByRole("figure", { name: "Campo de batalha" })).toHaveCount(0);
  await expect(main.getByRole("figure", { name: "Cena da profissão" })).toHaveAttribute("data-job", "mining");
  await expect(main.getByRole("tab")).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await capture(page, "61-coleta-iniciada");
});

test("coleta em andamento: resultado confirmado e parada agendada para o fim do ciclo", async ({ page }) => {
  const state = professionsState();
  const professions = emptyProfessionsMock();
  state.professions = professions;
  state.activities = [gatheringActivity(ids.mage, "green-fields:silverleaf-meadow", 10 * minute)];
  await mockApi(page, state);
  await page.goto(`/profissoes?personagem=${ids.mage}`);
  const main = panelOf(page);
  await expect(main.getByRole("heading", { name: "Coletando: Campo de folha-de-prata" })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Coletando: Campo de folha-de-prata" })).not.toBeFocused();
  await main.getByLabel("Seção do ofício em andamento").selectOption("details");
  await expect(main.getByText("Ciclos confirmados")).toBeVisible();
  await expect(main.getByRole("list", { name: "Itens obtidos" })).toHaveCount(0);
  await main.getByLabel("Seção do ofício em andamento").selectOption("results");
  await main.getByLabel("Seção do resultado").selectOption("products");
  await expect(main.getByRole("list", { name: "Produtos obtidos" })).toContainText("Folha-de-prata×20");
  await main.getByLabel("Seção do resultado").selectOption("xp");
  await expect(main.getByText("Herbologia: +80 XP.")).toBeVisible();
  await expect(main.getByText("A coleta termina ao fim do ciclo atual, às")).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await capture(page, "61-coleta-em-andamento");

  await main.getByRole("button", { name: "Parar coleta" }).click();
  const dialog = page.getByRole("dialog", { name: "Parar a coleta?" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByText(/A coleta termina ao fim do ciclo atual \(em \d+ s\); o ciclo será entregue\./)).toBeVisible();
  await expect(dialog.getByText("O ciclo em andamento é perdido")).toHaveCount(0);
  await expect(dialog.getByText("continua ocupado e não pode ser dispensado")).toBeVisible();
  await capture(page, "62-parar-coleta");
  await dialog.getByRole("button", { name: "Continuar atividade" }).click();
  await expect(dialog).toBeHidden();
  expect(state.activities[0]?.finishedAt).toBeNull();
  expect(state.activities[0]?.stopMs).toBeNull();

  // O pedido agenda o encerramento: a coleta segue aberta, o personagem continua ocupado e o ciclo ainda será entregue.
  await main.getByRole("button", { name: "Parar coleta" }).click();
  await dialog.getByRole("button", { name: "Parar coleta" }).click();
  await expect(dialog).toBeHidden();
  const closing = main.getByText(/A coleta termina ao fim do ciclo atual, às \d{2}:\d{2}:\d{2} \(em \d+ s\)\. O ciclo será entregue\./);
  await expect(closing).toBeVisible();
  await expect(main.getByRole("heading", { name: "Coletando: Campo de folha-de-prata" })).toBeVisible();
  await expect(main.getByText("Encerrando atividade", { exact: true }).first()).toBeVisible();
  await expect(main.getByRole("button", { name: "Parar coleta" })).toBeDisabled();
  await expect(main.getByRole("button", { name: "Parar coleta" })).toHaveAccessibleDescription(/A coleta termina ao fim do ciclo atual/);
  await expect(main.getByRole("heading", { name: "Última atividade" })).toHaveCount(0);
  expect(state.activities[0]?.finishedAt).toBeNull();
  const scheduled = state.activities[0]?.stopMs ?? 0;
  expect(scheduled % 30_000).toBe(0);
  expect(scheduled).toBeGreaterThan(10 * minute);
  expect(state.inventory.stacks.find(({ itemId }) => itemId === "silverleaf")?.quantity).toBeUndefined();
  await expectNoHorizontalOverflow(page);
  await capture(page, "62-coleta-encerrando");

  // Depois do instante agendado, atualizar mostra o resultado, com o ciclo que terminava no encerramento.
  professions.advanceMs = 2 * minute;
  await main.getByRole("button", { name: /^Atualiz/ }).click();
  await expect(main.getByRole("heading", { name: "Última atividade" })).toBeVisible();
  await expect(main.getByText("Atividade interrompida", { exact: true })).toBeVisible();
  const cycles = scheduled / 30_000;
  await main.getByLabel("Seção do resultado").selectOption("products");
  await expect(main.getByRole("list", { name: "Produtos obtidos" })).toContainText(`Folha-de-prata×${cycles}`);
  await main.getByLabel("Seção de profissões").selectOption("levels");
  await expect(main.getByRole("tab", { name: "Coleta" })).toBeVisible();
  expect(state.inventory.stacks.find(({ itemId }) => itemId === "silverleaf")?.quantity).toBe(String(cycles));
  await expect(main.getByRole("meter", { name: "Experiência em Herbologia" })).toHaveAttribute("aria-valuenow", String(cycles * 4));
  await expectNoHorizontalOverflow(page);
  await capture(page, "62-coleta-encerrada");
});

test("coleta encerrando: depois do instante agendado a tela sincroniza sozinha e entrega o ciclo", async ({ page }) => {
  const state = professionsState();
  // Fim do ciclo de 30 s em cerca de 6 s: a contagem zera e a consulta periódica fecha a coleta sem clique. A margem cobre
  // o carregamento da página sob carga paralela; se o clique em "Parar coleta" perdesse o fim do ciclo, o encerramento iria
  // para o ciclo seguinte, 30 s depois, além da espera de 20 s abaixo.
  state.activities = [gatheringActivity(ids.mage, "green-fields:silverleaf-meadow", 10 * minute + 24_000)];
  await mockApi(page, state);
  await page.goto(`/profissoes?personagem=${ids.mage}`);
  const main = panelOf(page);
  await main.getByRole("button", { name: "Parar coleta" }).click();
  await page.getByRole("dialog", { name: "Parar a coleta?" }).getByRole("button", { name: "Parar coleta" }).click();
  await expect(main.getByText(/A coleta termina ao fim do ciclo atual, às/)).toBeVisible();
  await expect(main.getByRole("heading", { name: "Última atividade" })).toBeVisible({ timeout: 20_000 });
  await expect(main.getByText("Atividade interrompida", { exact: true })).toBeVisible();
  await main.getByLabel("Seção do resultado").selectOption("products");
  await expect(main.getByRole("list", { name: "Produtos obtidos" })).toContainText("Folha-de-prata×21");
});

test("dispensar personagem com coleta aberta mostra a recusa do servidor e funciona depois do fechamento", async ({ page }) => {
  const state = professionsState();
  const professions = emptyProfessionsMock();
  state.professions = professions;
  state.activities = [gatheringActivity(ids.mage, "green-fields:silverleaf-meadow", 10 * minute)];
  await mockApi(page, state);
  await page.goto(`/equipe/${ids.mage}`);
  await page.getByRole("tab", { name: "Resumo" }).click();
  await page.getByRole("button", { name: "Dispensar Mago" }).click();
  const dialog = page.getByRole("dialog", { name: "Dispensar Mago?" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByText("Uma coleta em andamento precisa ser encerrada antes")).toBeVisible();
  await dialog.getByRole("button", { name: "Dispensar Mago" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Encerre a coleta e aguarde o fim do ciclo atual antes de excluir o personagem.");
  expect(await dialog.locator("[data-dialog-body]").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await expect(dialog).toBeVisible();
  expect(state.characters.some(({ id }) => id === ids.mage)).toBe(true);
  await expect(page).toHaveURL(new RegExp(`/equipe/${ids.mage}\\?aba=resumo$`));
  await capture(page, "62-dispensar-coleta-recusada");

  // Coleta fechada no fim do ciclo: o mesmo pedido passa.
  state.activities = [gatheringActivity(ids.mage, "green-fields:silverleaf-meadow", 10 * minute)];
  professions.advanceMs = 0;
  await page.goto(`/profissoes?personagem=${ids.mage}`);
  await panelOf(page).getByRole("button", { name: "Parar coleta" }).click();
  await page.getByRole("dialog", { name: "Parar a coleta?" }).getByRole("button", { name: "Parar coleta" }).click();
  await expect(panelOf(page).getByText(/A coleta termina ao fim do ciclo atual, às/)).toBeVisible();
  professions.advanceMs = 2 * minute;
  await panelOf(page).getByRole("button", { name: /^Atualiz/ }).click();
  await panelOf(page).getByRole("combobox", { name: "Seção de profissões" }).selectOption("report");
  await expect(panelOf(page).getByRole("heading", { name: "Última atividade" })).toBeVisible();
  await page.goto(`/equipe/${ids.mage}`);
  await page.getByRole("tab", { name: "Resumo" }).click();
  await page.getByRole("button", { name: "Dispensar Mago" }).click();
  await page.getByRole("dialog", { name: "Dispensar Mago?" }).getByRole("button", { name: "Dispensar Mago" }).click();
  await expect(page).toHaveURL(/\/equipe$/);
  expect(state.characters.some(({ id }) => id === ids.mage)).toBe(false);
});

test("navegação pelo catálogo de fabricação preserva a fila e aplica filtros ao catálogo inteiro", async ({ page }) => {
  await mockApi(page, professionsState());
  await page.goto(`/profissoes?personagem=${ids.warrior}&aba=fabricacao`);
  const main = panelOf(page);
  const recipes = main.getByLabel("Receita de fabricação");
  await expect.poll(() => recipes.getByRole("option").count()).toBeGreaterThan(8);
  await recipes.selectOption("brew-minor-health-potion");
  await main.getByRole("button", {name:"Adicionar à fila: Preparar poção de vida menor"}).click();
  await expect(main.getByText("Na fila: 1 unidade")).toBeVisible();
  await filterRecipes(page, "profissão", "Alquimia");
  await expect(main.getByRole("button", { name: "Filtros (1)" })).toBeVisible();
  await expect(recipes.getByRole("option")).toHaveCount(1);
  await expect(main.getByText("Na fila: 1 unidade")).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("fabricação: requisitos da receita, nível do fabricante e filtros", async ({ page }) => {
  const state = professionsState();
  state.professions = {
    ...emptyProfessionsMock(), learned: ["smelt-iron-ingot"],
    levels: { [ids.mage]: { blacksmithing: { level: 3, into: 0 } } },
  };
  await mockApi(page, state);
  await page.goto(`/profissoes?personagem=${ids.warrior}&aba=fabricacao`);
  const main = panelOf(page);
  await expect(main.getByRole("tab", { name: "Fabricação" })).toHaveAttribute("aria-selected", "true");
  await main.getByLabel("Seção de profissões").selectOption("levels");
  await expect(main.getByRole("heading", { name: "Níveis de fabricação" })).toBeVisible();
  await expect(main.getByRole("meter")).toHaveCount(5);

  await main.getByLabel("Seção de profissões").selectOption("catalog");
  const recipes = main.getByLabel("Receita de fabricação");
  await recipes.selectOption("smelt-iron-ingot");
  const ingot = main.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Fundir lingote de ferro" }) });
  await expect(ingot.getByText("Receita conhecida pela conta, mas exige Ferraria 3 neste personagem (nível atual: 1).")).toBeVisible();
  await expect(ingot.getByRole("button", { name: "Adicionar à fila: Fundir lingote de ferro" })).toBeDisabled();
  await expect(ingot.getByRole("group", { name: "Quantidade a fabricar" })).toHaveCount(0);
  await recipes.selectOption("forge-iron-greaves");
  const greaves = main.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Forjar grevas de ferro" }) });
  await expect(greaves.getByText("Receita desconhecida pela conta. Ela é aprendida quando um personagem chega a Ferraria 5.")).toBeVisible();
  await expect(greaves.getByText("Grevas de ferro", { exact: false }).first()).toBeVisible();
  await expect(greaves.getByText("(Incomum)")).toBeVisible();
  await expect(greaves.getByRole("list", { name: "Insumos" })).toContainText(/Lingote de ferro\s*×4/);
  await recipes.selectOption("smelt-copper-ingot");
  await expect(main.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Fundir lingote de cobre" }) })
    .getByText("Conhecida pela conta. Exige Ferraria 1.")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "69-fabricacao-requisitos");

  await filterRecipes(page, "profissão", "Ferraria");
  await expect(recipes.getByRole("option", { name: /Serrar tábua de pinho/ })).toHaveCount(0);
  await filterRecipes(page, "disponibilidade", "Posso fabricar");
  await expect(main.getByRole("button", { name: "Filtros (2)" })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Fundir lingote de cobre" })).toBeVisible();
  await expect(recipes.getByRole("option")).toHaveCount(1);

  await chooseCharacter(page, "Mago");
  await filterRecipes(page, "disponibilidade", "Conhecidas pela conta");
  await recipes.selectOption("smelt-iron-ingot");
  await expect(ingot.getByText("Conhecida pela conta. Exige Ferraria 3.")).toBeVisible();
  await expect(ingot.getByRole("button", { name: "Adicionar à fila: Fundir lingote de ferro" })).toBeEnabled();
  await expect(recipes.getByRole("option", { name: /Forjar grevas de ferro/ })).toHaveCount(0);
});

test("fabricação: fila com cotação insuficiente, ajuste e início confirmado", async ({ page }) => {
  const state = professionsState();
  state.inventory = { ...state.inventory, stacks: [...state.inventory.stacks, { itemId: "copper-ore", quantity: "4" }] };
  await mockApi(page, state);
  await page.goto(`/profissoes?personagem=${ids.warrior}&aba=fabricacao`);
  const main = panelOf(page);
  const add = main.getByRole("button", { name: "Adicionar à fila: Fundir lingote de cobre" });
  await expect(main.getByRole("button", { name: "Fabricar 1" })).toBeEnabled();
  await expect(main.getByRole("button", { name: "Abrir fila" })).toHaveCount(0);
  await expect(main.getByText("(tem 4)")).toBeVisible();
  await add.click();
  await add.click();
  await expect(main.getByText("2 unidades em 1 receita, 40 s de 12 h.")).toBeVisible();
  await expect(main.getByText("Na fila: 2 unidades")).toBeVisible();
  // Com a fila montada, o cartão não oferece "Fabricar N": só acumular ou abrir a fila inteira.
  await expect(main.getByRole("button", { name: /^Fabricar \d/ })).toHaveCount(0);

  await main.getByRole("button", { name: "Abrir fila" }).click();
  const dialog = page.getByRole("dialog", { name: "Fila de fabricação" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog).toHaveAccessibleDescription("Fabricante: Guerreiro");
  const sections = dialog.getByRole("radiogroup", { name: "Seção da fila de fabricação" });
  await sections.getByText("Regras", { exact: true }).click();
  await expect(dialog.getByText("Produtos intermediários não alimentam as entradas seguintes da mesma fila.")).toBeVisible();
  await expect(dialog.getByText("Ao encerrar, a unidade em andamento não gera produto e as não concluídas devolvem insumos e ouro.")).toBeVisible();
  await expect(dialog.getByText("A fila é fixa: para alterá-la, encerre a atividade e inicie outra.").first()).toBeVisible();
  await dialog.getByRole("button", { name: "Revisar reserva" }).click();
  const needs = dialog.getByRole("list", { name: "Insumos reservados" });
  await expect(needs).toContainText("Minério de cobrePrecisa de 6, disponível 4.Faltam 2.");
  await expect(dialog.getByRole("alert").filter({ hasText: "Insumos ou ouro insuficientes" })).toBeVisible();
  const submit = dialog.getByRole("button", { name: "Iniciar fabricação" });
  await expect(submit).toBeDisabled();
  await capture(page, "63-fila-insuficiente");

  await sections.getByText("Fila", { exact: true }).click();
  await dialog.getByRole("button", { name: "Menos uma unidade: Fundir lingote de cobre" }).click();
  await dialog.getByRole("button", { name: "Revisar reserva" }).click();
  await expect(needs).toContainText("Minério de cobrePrecisa de 3, disponível 4.Suficiente.");
  await expect(dialog.getByText("Há insumos e ouro para toda a fila. A duração confirmada é de 20 s.")).toBeVisible();
  await expect(submit).toBeEnabled();
  await capture(page, "64-fila-suficiente");

  await submit.click();
  await expect(dialog).toBeHidden();
  const heading = main.getByRole("heading", { name: "Fabricando: Fundir lingote de cobre, 1 unidade" });
  await expect(heading).toBeVisible();
  await expect(heading).toBeFocused();
  await main.getByLabel("Seção do ofício em andamento").selectOption("details");
  await expect(main.getByText("Unidades confirmadas")).toBeVisible();
  await main.getByLabel("Seção do ofício em andamento").selectOption("queue");
  await expect(main.getByRole("list", { name: "Fila de fabricação" })).toContainText(/Fundir lingote de cobre\s*×1/);
  // A reserva vem da atividade confirmada pelo servidor; esta receita não custa ouro.
  await main.getByLabel("Seção do ofício em andamento").selectOption("stock");
  await expect(main.getByRole("heading", { name: "Reservado" })).toBeVisible();
  await expect(main.getByRole("list", { name: "Insumos ainda reservados" })).toContainText("Minério de cobre×3");
  await expect(main.getByText("Ouro reservado:")).toHaveCount(0);
  expect(state.activities.map(({ kind }) => kind)).toEqual(["crafting"]);
  expect(state.inventory.stacks.find(({ itemId }) => itemId === "copper-ore")?.quantity).toBe("1");
  await expectNoHorizontalOverflow(page);
  await capture(page, "65-fabricacao-iniciada");
});

test("fabricação: fila acima de 12 horas bloqueia o início e o servidor recusa receitas fora de regra", async ({ page }) => {
  const state = professionsState();
  await mockApi(page, state);
  await page.goto(`/profissoes?personagem=${ids.warrior}&aba=fabricacao`);
  const main = panelOf(page);
  await main.getByRole("button", { name: "Adicionar à fila: Fundir lingote de cobre" }).click();
  await main.getByRole("button", { name: "Abrir fila" }).click();
  const dialog = page.getByRole("dialog", { name: "Fila de fabricação" });
  await dialog.getByRole("button", { name: "Revisar reserva" }).click();
  await expect(dialog.getByRole("list", { name: "Insumos reservados" })).toContainText("Faltam 3.");
  const sections = dialog.getByRole("radiogroup", { name: "Seção da fila de fabricação" });
  await sections.getByText("Fila", { exact: true }).click();

  const quantity = dialog.getByLabel("Unidades: Fundir lingote de cobre");
  await quantity.fill("3000");
  await quantity.press("Tab");
  await expect(dialog.getByText("A fila passa do limite de 12 h. Reduza as quantidades para iniciar.")).toBeVisible();
  await dialog.getByRole("button", { name: "Revisar reserva" }).click();
  await expect(dialog.getByRole("list", { name: "Insumos reservados" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Iniciar fabricação" })).toBeDisabled();
  await expectNoHorizontalOverflow(page);
  await capture(page, "64-fila-limite");

  await sections.getByText("Fila", { exact: true }).click();
  await dialog.getByRole("button", { name: "Remover da fila: Fundir lingote de cobre" }).click();
  await expect(dialog).toBeHidden();
  await expect(main.getByRole("button", { name: "Fabricar 1" })).toBeEnabled();
});

test("fabricação em andamento: encerramento devolve insumos e ouro das unidades não concluídas", async ({ page }) => {
  const state = professionsState();
  const current = craftingActivity(ids.mage, [{ recipeId: "brew-minor-health-potion", quantity: 5 }], 50_000);
  state.activities = [current];
  state.professions = { ...emptyProfessionsMock(), reservations: { [current.id]: { stacks: [{ itemId: "silverleaf", quantity: 15n }], gold: 10n } } };
  await mockApi(page, state);
  await page.goto(`/profissoes?personagem=${ids.mage}`);
  const main = panelOf(page);
  await expect(main.getByRole("heading", { name: "Fabricando: Preparar poção de vida menor, 5 unidades" })).toBeVisible();
  await expect(main.getByRole("meter", { name: "Unidades concluídas da fila" })).toHaveAttribute("aria-valuemax", "5");
  await main.getByLabel("Seção do ofício em andamento").selectOption("queue");
  await expect(main.getByRole("list", { name: "Fila de fabricação" })).toContainText(/Preparar poção de vida menor\s*×5/);
  await main.getByLabel("Seção do ofício em andamento").selectOption("stock");
  const reserved = main.getByRole("region", { name: "Reservado" });
  await expect(reserved.getByRole("list", { name: "Insumos ainda reservados" })).toContainText("Folha-de-prata×15");
  await expect(reserved.getByText("Ouro reservado:")).toContainText("10");
  await expect(reserved.getByText("O que sobrar da reserva volta à conta ao encerrar.")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "65-fabricacao-em-andamento");

  await main.getByRole("button", { name: "Parar fabricação" }).click();
  const dialog = page.getByRole("dialog", { name: "Parar a fabricação?" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByText("A unidade em andamento não gera produto parcial: os insumos e o ouro dela voltam à conta.")).toBeVisible();
  await expect(dialog.getByText("Os insumos e o ouro das unidades ainda não iniciadas também voltam à conta.")).toBeVisible();
  await capture(page, "66-parar-fabricacao");
  await dialog.getByRole("button", { name: "Parar fabricação" }).click();
  await expect(dialog).toBeHidden();

  await expect(main.getByRole("heading", { name: "Última atividade" })).toBeVisible();
  await expect(main.getByText("Unidades concluídas: 2 de 5.")).toBeVisible();
  await expect(main.getByText("Unidades fabricadas")).toBeVisible();
  await main.getByLabel("Seção do resultado").selectOption("products");
  await expect(main.getByRole("list", { name: "Produtos obtidos" })).toContainText("Poção de vida menor×4");
  await main.getByLabel("Seção do resultado").selectOption("consumed");
  await expect(main.getByRole("list", { name: "Insumos consumidos" })).toContainText("Folha-de-prata×6");
  await main.getByLabel("Seção do resultado").selectOption("returned");
  await expect(main.getByRole("list", { name: "Insumos devolvidos" })).toContainText("Folha-de-prata×9");
  await main.getByLabel("Seção do resultado").selectOption("production");
  await expect(main.getByText("Ouro consumido")).toBeVisible();
  await main.getByLabel("Seção do resultado").selectOption("xp");
  await expect(main.getByText("Alquimia: +12 XP.")).toBeVisible();
  expect(state.inventory.stacks.find(({ itemId }) => itemId === "silverleaf")?.quantity).toBe("9");
  expect(state.inventory.gold).toBe("12486");
  await expectNoHorizontalOverflow(page);
  await capture(page, "66-fabricacao-encerrada");
});

test("atividades de profissão mostram coleta e oficina no detalhe sem canvas de combate nem replay", async ({ page }, info) => {
  const state = professionsState();
  state.activities = [
    gatheringActivity(ids.warrior, "green-fields:copper-vein", 5 * minute),
    craftingActivity(ids.mage, [{ recipeId: "smelt-copper-ingot", quantity: 3 }, { recipeId: "weave-linen-cloth", quantity: 2 }], 0),
  ];
  await mockApi(page, state);
  await page.goto("/expedicoes");
  const list = page.getByRole("region", { name: "Expedições" });
  await expect(list.getByText("Coletando", { exact: true })).toBeVisible();
  await expect(list.getByText("Veio de cobre")).toBeVisible();
  await expect(list.getByText("Fabricando", { exact: true })).toBeVisible();
  await expect(list.getByText("2 receitas, 5 unidades")).toBeVisible();
  await expect(list.getByText("Localidade desativada")).toHaveCount(0);
  await expect(list.getByRole("button", { name: /Iniciar atividade de/ })).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await capture(page, "67-expedicoes-profissoes");

  await page.goto("/");
  const team = page.getByRole("region", { name: "Sua equipe agora" });
  await expect(team.getByRole("link", { name: /^Guerreiro, nível/ })).toContainText("Coletando");
  await expect(team.getByRole("link", { name: /^Mago, nível/ })).toContainText("Fabricando");
  await expectNoHorizontalOverflow(page);
  await team.getByRole("link", { name: /^Guerreiro, nível/ }).click();
  await expect(page).toHaveURL(new RegExp(`/profissoes\\?personagem=${ids.warrior}$`));
  await expect(page.getByRole("main").getByRole("heading", { name: "Coletando: Veio de cobre" })).toBeVisible();

  await page.goto(`/expedicoes/${ids.warrior}`);
  const main = page.getByRole("main");
  await expect(page.getByRole("heading", { name: "Coleta", level: 1 })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Coletando: Veio de cobre" })).toBeVisible();
  await expect(main.getByRole("link", { name: "Ver último combate" })).toHaveCount(0);
  await expect(main.getByRole("figure", { name: "Campo de batalha" })).toHaveCount(0);
  const scene = main.getByRole("figure", { name: "Cena da profissão" });
  await expect(scene).toHaveAttribute("data-job", "mining");
  await expect(scene.getByText("Mina", { exact: true })).toBeVisible();
  await expect(scene).toHaveCSS("--work-art", /mine/);
  await expect(scene.locator(".working-arm .tool svg")).toBeVisible();
  await expect(scene.locator(".actor")).toHaveCSS("animation-name", /grip-gesture/);
  await expect(scene.locator(".working-arm [data-grip='support']")).toBeVisible();
  await expect(scene.locator("canvas")).toHaveCount(0);
  await capture(page, "67-cena-mineracao");
  if (info.project.name === "desktop-1280") {
    const arm = scene.locator(".working-arm");
    const pose = (phase: number) => scene.evaluate((element, offset) => {
      for (const animation of element.getAnimations({ subtree: true })) {
        const duration = animation.effect?.getTiming().duration;
        if (typeof duration !== "number") continue;
        animation.pause();
        animation.currentTime = duration * offset;
      }
    }, phase);
    await pose(.28);
    const lift = await arm.evaluate((element) => getComputedStyle(element).rotate);
    await pose(.47);
    const hit = await arm.evaluate((element) => getComputedStyle(element).rotate);
    expect(lift).not.toBe(hit);
    for (let frame = 0; frame < 18; frame++) {
      await pose(frame / 18);
      await scene.screenshot({ path: info.outputPath(`mina-${String(frame).padStart(2, "0")}.png`) });
    }
  }

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/expedicoes/${ids.mage}`);
  await expect(scene).toHaveAttribute("data-job", "blacksmithing");
  await expect(scene.getByText("Oficina")).toBeVisible();
  await expect(scene).toHaveCSS("--work-art", /blacksmithing/);
  await expect(scene.getByText(/Fundir lingote de cobre/)).toBeVisible();
  await expect(scene.getByRole("meter", { name: "Unidades concluídas da fila" })).toHaveAttribute("aria-valuemax", "5");
  await expect(scene.locator(".working-arm")).toHaveCSS("animation-name", "none");
  await capture(page, "67-cena-ferraria");
  state.activities = state.activities.map((entry) => entry.characterId === ids.mage && entry.profession?.kind === "crafting"
    ? { ...entry, processedMs: 60_000, profession: { ...entry.profession, completedUnits: 3 } }
    : entry);
  await main.getByRole("button", { name: /^Atualiz/ }).click();
  await expect(scene).toHaveAttribute("data-job", "tailoring");
  await expect(scene).toHaveCSS("--work-art", /tailoring/);
  await expect(scene.getByText(/Tecer tecido de linho/)).toBeVisible();
  await expect(scene.getByRole("meter", { name: "Unidades concluídas da fila" })).toHaveAttribute("aria-valuenow", "3");
  await capture(page, "67-cena-costura");
  await expectNoHorizontalOverflow(page);
});

test("fabricação sem descrição do servidor mantém aviso, indicador de atualização e parada", async ({ page }) => {
  const state = professionsState();
  // O servidor omite `profession` quando não consegue ler o checkpoint; o tipo continua em `kind`.
  const { profession: _omitted, ...unreadable } = craftingActivity(ids.mage, [{ recipeId: "smelt-copper-ingot", quantity: 3 }], 0);
  state.activities = [unreadable];
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.mage}`);
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Fabricando", exact: true })).toBeVisible();
  await expect(main.getByRole("status").filter({ hasText: "O servidor não conseguiu descrever o andamento desta fabricação." })).toBeVisible();
  await expect(main.getByRole("button", { name: /^Atualiz/ })).toBeVisible();
  await expect(main.getByRole("button", { name: "Parar fabricação" })).toBeEnabled();
  await expect(main.getByRole("figure", { name: "Campo de batalha" })).toHaveCount(0);
  await expect(main.getByRole("figure", { name: "Cena da profissão" }).getByText("Progresso indisponível")).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("cada ofício carrega sua própria pintura e ferramenta", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1280", "A responsividade da cena é exercitada nas demais verificações.");
  const state = professionsState();
  await mockApi(page, state);
  const scenes = [
    ["mining", "green-fields:copper-vein", null],
    ["woodcutting", "green-fields:pine-grove", null],
    ["herbalism", "green-fields:silverleaf-meadow", null],
    ["blacksmithing", null, "smelt-copper-ingot"],
    ["carpentry", null, "saw-pine-plank"],
    ["tailoring", null, "weave-linen-cloth"],
    ["jewelcrafting", null, "cast-copper-ring"],
    ["alchemy", null, "brew-minor-health-potion"],
  ] as const;
  const artwork = new Set<string>();
  for (const [job, nodeId, recipeId] of scenes) {
    state.activities = [nodeId !== null ? gatheringActivity(ids.warrior, nodeId, 0)
      : craftingActivity(ids.warrior, [{ recipeId, quantity: 2 }], 0)];
    await page.goto(`/expedicoes/${ids.warrior}`);
    const scene = page.getByRole("figure", { name: "Cena da profissão" });
    await expect(scene).toHaveAttribute("data-job", job);
    await expect(scene.locator(".working-arm .tool svg")).toBeVisible();
    if (job === "mining" || job === "woodcutting") {
      const tool = job === "mining" ? "pickaxe" : "wood-axe";
      await expect(scene.locator(`.working-arm .tool [data-tool="${tool}"]`)).toBeAttached();
      for (const [pose, offset] of [["pronta", 0], ["preparo", .28], ["contato", .47]] as const) {
        await scene.evaluate((element, phase) => {
          for (const animation of element.getAnimations({ subtree: true })) {
            const duration = animation.effect?.getTiming().duration;
            if (typeof duration !== "number") continue;
            animation.pause();
            animation.currentTime = duration * phase;
          }
        }, offset);
        const distance = await scene.evaluate((element) => {
          const hand = element.querySelector("[data-grip='support']")?.getBoundingClientRect();
          const wrist = element.querySelector(".support-arm .wrist")?.getBoundingClientRect();
          if (!hand || !wrist) return Infinity;
          return Math.hypot(hand.x + hand.width / 2 - wrist.x, hand.y + hand.height / 2 - wrist.y);
        });
        expect(distance).toBeLessThan(2);
        await scene.screenshot({ path: info.outputPath(`${tool}-${pose}.png`) });
      }
    } else {
      await expect(scene.locator(".support-arm")).toHaveCount(0);
    }
    const url = await scene.evaluate(async (element) => {
      const art = getComputedStyle(element).getPropertyValue("--work-art").match(/^url\(["']?(.*?)["']?\)$/)?.[1];
      const css = getComputedStyle(element, "::before").backgroundImage;
      if (!art || !css.includes(art) || !(await fetch(art)).ok) return null;
      return art;
    });
    expect(url).not.toBeNull();
    if (url) artwork.add(url);
  }
  expect(artwork.size).toBe(8);
});

test("profissão encerrada libera uma nova expedição pela lista", async ({ page }) => {
  const state = professionsState();
  state.activities = [{
    ...craftingActivity(ids.mage, [{ recipeId: "smelt-copper-ingot", quantity: 1 }], 20_000),
    finishedAt: new Date().toISOString(), endReason: "completed",
  }];
  await mockApi(page, state);
  await page.goto("/expedicoes");
  const list = page.getByRole("region", { name: "Expedições" });
  await expect(list.getByText("Fila de fabricação concluída")).toBeVisible();
  await expect(list.getByRole("link", { name: "Ver fabricação de Mago" })).toHaveAttribute("href", new RegExp(`/profissoes\\?personagem=${ids.mage}$`));
  await list.getByRole("button", { name: "Iniciar atividade de Mago" }).click();
  const start = page.getByRole("dialog", { name: "Iniciar atividade" });
  await expectAdaptiveDialog(page, start);
  await expect(start.getByRole("button", { name: "Iniciar atividade", exact: true })).toBeVisible();
  await start.getByRole("button", { name: "Iniciar atividade", exact: true }).click();
  await expect(start).toBeHidden();
  await expect(list.getByText("Em expedição", { exact: true })).toBeVisible();
});

test("relatório offline resume produção de profissões", async ({ page }) => {
  const state = professionsState();
  // O resultado agregado não tem tipo: o mesmo personagem coletou (ciclos) e fabricou (unidades) na janela.
  state.report = offlineReport.parse({
    since: "2026-11-28T10:00:00.000Z", generatedAt: new Date().toISOString(),
    characters: [{
      experience: "0", gold: "0", victories: 0, defeats: 0, draws: 0, interrupted: 0, level: null, characterId: ids.mage, finishedActivities: 1,
      loot: [{ itemId: "linen-cloth", quantity: "3" }], equipmentGrants: ["linen-sandals"],
      consumed: [{ itemId: "flax-fiber", quantity: "9" }, { itemId: "linen-cloth", quantity: "3" }],
      returned: [{ itemId: "flax-fiber", quantity: "3" }],
      profession: {
        cycles: 12, units: 4, completed: [{ recipeId: "weave-linen-cloth", units: 3 }, { recipeId: "sew-linen-sandals", units: 1 }],
        progress: [{ professionId: "tailoring", experience: "33", levelBefore: 2, level: 3 }],
        goldConsumed: "10", goldReturned: "20", learnedRecipes: ["sew-linen-sandals"],
      },
    }],
  }).characters;
  await mockApi(page, state);
  await page.addInitScript((accountId) => localStorage.setItem(`medieval-rpg.report-seen.${accountId}`, "2026-11-28T10:00:00.000Z"), state.account.id);
  await page.goto("/");
  const report = page.getByRole("dialog", { name: "Resumo de atividades" });
  await expect(report).toBeVisible();
  await expect(report.getByText("1 atividade encerrada")).toBeVisible();
  await expect(report.getByText("Unidades fabricadas")).toBeVisible();
  await expect(report.getByText("Ciclos concluídos")).toBeVisible();
  await expect(report.getByText("Vitórias")).toHaveCount(0);
  await expect(report.getByText("Abates")).toHaveCount(0);
  await report.getByRole("combobox", { name: "Seção do resultado" }).selectOption("products");
  expect(await report.locator("[data-dialog-body]").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await expect(report.getByRole("list", { name: "Produtos obtidos" })).toContainText("Tecido de linho×3");
  await expect(report.getByRole("list", { name: "Produtos obtidos" })).toContainText("Sandálias de linho×1");
  await report.getByRole("combobox", { name: "Seção do resultado" }).selectOption("xp");
  expect(await report.locator("[data-dialog-body]").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await expect(report.getByText("Costura: +33 XP. Subiu do nível 2 para o 3.")).toBeVisible();
  await report.getByRole("combobox", { name: "Seção do resultado" }).selectOption("recipes");
  expect(await report.locator("[data-dialog-body]").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await expect(report.getByText("Receitas aprendidas pela conta: Costurar sandálias de linho.")).toBeVisible();
  await report.getByRole("combobox", { name: "Seção do resultado" }).selectOption("consumed");
  expect(await report.locator("[data-dialog-body]").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await expect(report.getByRole("list", { name: "Insumos consumidos" })).toContainText("Fibra de linho×9");
  await report.getByRole("combobox", { name: "Seção do resultado" }).selectOption("returned");
  expect(await report.locator("[data-dialog-body]").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await expect(report.getByRole("list", { name: "Insumos devolvidos" })).toContainText("Fibra de linho×3");
  await report.getByLabel("Seção do resultado").selectOption("production");
  await expect(report.getByText("Ouro devolvido")).toBeVisible();
  await expectAdaptiveDialog(page, report);
  await capture(page, "68-relatorio-profissoes");
});

test("ficha do personagem: aba Profissões lista os oito níveis e leva à gestão", async ({ page }) => {
  const state = professionsState();
  state.professions = { ...emptyProfessionsMock(), levels: { [ids.warrior]: { blacksmithing: { level: 2, into: 40 }, woodcutting: { level: 4, into: 10 } } } };
  state.activities = [gatheringActivity(ids.warrior, "green-fields:pine-grove", 2 * minute)];
  await mockApi(page, state);
  await page.goto(`/equipe/${ids.warrior}?aba=profissoes`);
  const tabs = page.getByRole("tablist", { name: "Seções do personagem" });
  await expect(tabs.getByRole("tab", { name: "Profissões" })).toHaveAttribute("aria-selected", "true");
  expect(await tabs.evaluate(async (element) => {
    await document.fonts.ready;
    return element.scrollWidth - element.clientWidth;
  })).toBe(0);
  const panel = page.getByRole("tabpanel");
  await expect(panel.getByRole("meter")).toHaveCount(3);
  await expect(panel.getByText("Nível 4", { exact:true })).toBeVisible();
  await panel.getByLabel("Grupo de profissões").selectOption("crafting");
  await expect(panel.getByRole("meter")).toHaveCount(5);
  await expect(panel.getByRole("meter", { name: "Experiência em Ferraria" })).toHaveAttribute("aria-valuenow", "40");

  await expect(panel.getByText("Coletando: Pinheiral.")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "68-ficha-profissoes");
  await panel.getByRole("link", { name: "Ver atividade de profissão" }).click();
  await expect(page).toHaveURL(new RegExp(`/profissoes\\?personagem=${ids.warrior}$`));
  await expect(page.getByRole("main").getByRole("heading", { name: "Coletando: Pinheiral" })).toBeVisible();
});

test("profissões: personagem em expedição precisa encerrar a atividade antes", async ({ page }) => {
  const state = professionsState();
  state.activities = [runningActivity(ids.warrior, 0)];
  await mockApi(page, state);
  await page.goto(`/profissoes?personagem=${ids.warrior}`);
  const main = page.getByRole("main");
  await expect(main.getByText("Guerreiro está em expedição.")).toBeVisible();
  await expect(main.getByRole("button", { name: /Coletar:/ })).toHaveCount(0);
  await expect(main.getByRole("link", { name: "Ver a atividade de Guerreiro" })).toHaveAttribute("href", `/expedicoes/${ids.warrior}`);
  await expectNoHorizontalOverflow(page);
  await capture(page, "60-profissoes-em-expedicao");
});

test("profissões: conta sem personagens convida ao recrutamento", async ({ page }) => {
  const state = populatedState();
  state.characters = [];
  await mockApi(page, state);
  await page.goto("/profissoes");
  await expect(page.getByRole("heading", { name: "Profissões esperam sua equipe" })).toBeVisible();
  await panelOf(page).getByRole("button", { name: "Recrutar personagem" }).click();
  await expectAdaptiveDialog(page, page.getByRole("dialog", { name: "Recrutar personagem" }));
});

// D-309: equipamento, atributos e habilidades não encerram coleta nem fabricação; expedições e dungeons continuam encerradas.
const buildChangeScenarios = [
  { label: "coleta", noun: "coleta", closes: false, activity: () => gatheringActivity(ids.warrior, "green-fields:copper-vein", 5 * minute) },
  { label: "fabricação", noun: "fabricação", closes: false,
    activity: () => craftingActivity(ids.warrior, [{ recipeId: "smelt-copper-ingot", quantity: 3 }], 0) },
  { label: "expedição", noun: "expedição", closes: true, activity: () => runningActivity(ids.warrior, 0) },
] as const;

for (const { label, noun, closes, activity } of buildChangeScenarios) {
  test(`${label} em andamento: equipar e aplicar pontos ${closes ? "continuam avisando" : "não avisam"} sobre o encerramento`, async ({ page }) => {
    const state = professionsState();
    await mockApi(page, state);
    // Cada etapa parte da atividade aberta: no combate, a etapa anterior a encerrou.
    const reopen = () => { state.activities = [activity()]; };
    const ended = () => state.activities[0]?.finishedAt !== null;
    const expectWarning = async (scope: Pick<Page, "getByText">, text: string | RegExp) => {
      await expect(scope.getByText(text)).toHaveCount(closes ? 1 : 0);
    };

    reopen();
    if (closes) {
      await page.goto(`/expedicoes/${ids.warrior}`);
      await page.getByRole("button", { name: "Detalhes", exact: true }).click();
      const details = page.getByRole("dialog", { name: "Detalhes e resultado" });
      await expect(details.getByText("Trocar equipamento ou aplicar pontos também encerra a atividade.")).toBeVisible();
    } else {
      await page.goto(`/profissoes?personagem=${ids.warrior}`);
      const main = page.getByRole("main");
      await main.getByRole("combobox", { name: "Seção do ofício em andamento" }).selectOption("details");
      await expect(main.getByText(`Trocar equipamento, atributos ou habilidades não interrompe a ${noun}.`)).toBeVisible();
      await expect(main.getByText(/encerra a atividade/)).toHaveCount(0);
    }

    // Item do inventário: a linha do personagem só avisa quando a atividade é de combate.
    reopen();
    await page.goto("/inventario");
    await page.getByRole("button", { name: /Botas de treino\s*Comum\s*\+20 Vida máxima, \+4 Defesa física\s*Pés, livre/ }).click();
    const item = page.getByRole("dialog", { name: "Botas de treino" });
    await expectAdaptiveDialog(page, item);
    const wearer = item.getByRole("listitem").filter({ hasText: "Guerreiro" });
    await expectWarning(wearer, "Equipar encerra a atividade.");
    await expect(wearer.getByText("Botas de treino", { exact: true })).toBeVisible();
    await wearer.getByRole("button", { name: "Equipar" }).click();
    // Em combate, a troca pelo inventário pede confirmação.
    if (closes) await page.getByRole("dialog", { name: "Encerrar a atividade?" }).getByRole("button", { name: "Encerrar e equipar" }).click();
    await expect(wearer.getByRole("button", { name: "Remover de Guerreiro" })).toBeVisible();
    expect(ended()).toBe(closes);

    // Espaço do personagem: o aviso do diálogo vale só para o combate.
    reopen();
    await page.goto(`/equipe/${ids.warrior}?aba=equipamento`);
    await page.getByRole("button", { name: /Pés\s*Botas de treino/ }).click();
    const slot = page.getByRole("dialog", { name: "Pés" });
    await expectAdaptiveDialog(page, slot);
    await expectWarning(slot, /Trocar o equipamento encerra a atividade em andamento/);
    await expectWarning(slot, "A troca encerra a atividade em andamento.");
    await slot.getByRole("button", { name: "Remover" }).click();
    await expect(slot).toBeHidden();
    expect(ended()).toBe(closes);

    // Atributos: o aviso ao lado do botão Aplicar.
    reopen();
    await page.goto(`/equipe/${ids.warrior}?aba=atributos`);
    await page.getByRole("button", { name: "Adicionar ponto em Força" }).click();
    const panel = page.getByRole("tabpanel");
    await expect(panel.getByRole("button", { name: "Aplicar 1 ponto" })).toBeVisible();
    await expectWarning(panel, "Aplicar encerra a atividade em andamento.");
    await expectNoHorizontalOverflow(page);
    await panel.getByRole("button", { name: "Aplicar 1 ponto" }).click();
    await expect(panel.getByRole("button", { name: /Aplicar/ })).toHaveCount(0);
    expect(ended()).toBe(closes);
  });
}
