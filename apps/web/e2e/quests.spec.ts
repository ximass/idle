import { expect, type Page, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, type MockState, populatedState } from "./mock-api";
import { finishedQuestsMock, questsMock } from "./quests-fixture";

const claimButton = (page: Page) => page.getByTestId("quests-card").getByRole("button", { name: "Receber recompensa" });

async function open(page: Page, state: MockState): Promise<void> {
  await mockApi(page, state);
  await page.goto("/");
  await page.getByText("Diário de missões", { exact: true }).click();
  await expect(page.getByRole("region", { name: "Missões" })).toBeVisible();
}

test("cartão: missão ativa com progresso, recompensa e resumo, abaixo do tutorial", async ({ page }) => {
  await open(page, populatedState());
  const card = page.getByRole("region", { name: "Missões" });
  await expect(card.getByTestId("quests-summary")).toHaveText("0 de 10 concluídas");
  await expect(card.getByRole("progressbar", { name: "Missões concluídas" })).toHaveAttribute("aria-valuenow", "0");
  const current = card.getByRole("article");
  await expect(current.getByRole("heading", { name: "Primeiro herói" })).toBeVisible();
  await expect(current.getByText("Crie um personagem na tela Acampamento.")).toBeVisible();
  await expect(current.getByText("Missão 1 de 10")).toBeVisible();
  await expect(current.getByTestId("quest-progress")).toHaveText("Progresso: 0/1");
  await expect(current.getByRole("progressbar", { name: "Progresso: Primeiro herói" })).toHaveAttribute("aria-valuetext", "0 de 1");
  const reward = current.getByRole("list", { name: "Recompensa" });
  await expect(reward.getByRole("listitem")).toHaveText(["Ouro×50", "Poção de vida menor×5"]);
  // Só a missão pronta oferece o botão; o aviso explica que o progresso conta o que já foi liquidado.
  await expect(claimButton(page)).toHaveCount(0);
  await expect(current.getByText(/só avança a missão depois de terminar ou sincronizar/)).toBeVisible();
  await expect(card.getByRole("button", { name: "Ver todas as missões" })).toBeVisible();
  // O tutorial permanece disponível sem competir com a primeira dobra.
  await page.locator("summary").filter({ hasText: "Primeiros passos" }).click();
  await expect(page.getByRole("region", { name: "Primeiros passos" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "missoes-cartao");

  // No palco do Acampamento os dois cartões ficam empilhados na mesma coluna, em qualquer largura: guia acima, missões abaixo.
  const guide = await page.getByRole("region", { name: "Primeiros passos" }).boundingBox();
  const quests = await card.boundingBox();
  if (guide === null || quests === null) throw new Error("Cartões sem geometria.");
  expect(quests.y).toBeGreaterThanOrEqual(guide.y + guide.height - 1);
});

test("reivindicação: confirma no diálogo, atualiza o ouro e ativa a próxima missão", async ({ page }) => {
  const state = populatedState();
  state.quests = questsMock({ claimed: 0, progress: 1 });
  await open(page, state);
  const keys: (string | undefined)[] = [];
  await page.route("**/api/quests/*/claim", (route) => {
    keys.push(route.request().headers()["idempotency-key"]);
    return route.fallback();
  });

  const banner = page.getByRole("banner");
  await expect(banner.getByText("Ouro: 12.480")).toBeVisible();
  await expect(page.getByTestId("quests-card").getByTestId("quest-progress")).toHaveText("Progresso: 1/1");
  await claimButton(page).click();
  const dialog = page.getByRole("dialog", { name: "Receber recompensa" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByText("Primeiro herói")).toBeVisible();
  await expect(dialog.getByRole("list", { name: "Recompensa" }).getByRole("listitem")).toHaveText(["Ouro×50", "Poção de vida menor×5"]);
  await capture(page, "missoes-confirmar");
  await dialog.getByRole("button", { name: "Confirmar recebimento" }).click();

  await expect(dialog).toBeHidden();
  const card = page.getByRole("region", { name: "Missões" });
  await expect(card.getByTestId("quest-notice")).toHaveText("Recompensa recebida: 50 de ouro, 5 × Poção de vida menor.");
  await expect(card.getByTestId("quests-summary")).toHaveText("1 de 10 concluídas");
  await expect(card.getByRole("heading", { name: "A primeira expedição" })).toBeVisible();
  await expect(card.getByText("Missão 2 de 10")).toBeVisible();
  await expect(card.getByTestId("quest-progress")).toHaveText("Progresso: 0/1");
  await expect(claimButton(page)).toHaveCount(0);
  await expect(banner.getByText("Ouro: 12.530")).toBeVisible();
  await expect(card.getByRole("heading", { name: "Missões" })).toBeFocused();

  expect(keys).toHaveLength(1);
  expect(keys[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  expect(state.quests.registered).toEqual(["recruit-first-hero"]);
  expect(state.inventory.stacks.find(({ itemId }) => itemId === "minor-health-potion")?.quantity).toBe("11");
  await expectNoHorizontalOverflow(page);
  await capture(page, "missoes-cartao-proxima");
});

test("reivindicação: falha de rede reaproveita a chave e não paga duas vezes", async ({ page }) => {
  const state = populatedState();
  state.quests = questsMock({ claimed: 0, progress: 1 });
  await open(page, state);
  const keys: (string | undefined)[] = [];
  let attempts = 0;
  await page.route("**/api/quests/*/claim", (route) => {
    keys.push(route.request().headers()["idempotency-key"]);
    attempts += 1;
    return attempts === 1 ? route.abort("failed") : route.fallback();
  });

  await claimButton(page).click();
  const dialog = page.getByRole("dialog", { name: "Receber recompensa" });
  await dialog.getByRole("button", { name: "Confirmar recebimento" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Sem conexão com o servidor");
  await expect(dialog).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "missoes-falha-rede");
  await dialog.getByRole("button", { name: "Confirmar recebimento" }).click();
  await expect(dialog).toBeHidden();

  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
  expect(state.quests.registered).toEqual(["recruit-first-hero"]);
  await expect(page.getByRole("banner").getByText("Ouro: 12.530")).toBeVisible();
});

test("reivindicação: recusa 409 mostra a mensagem da API, não cobra e relê a cadeia", async ({ page }) => {
  const state = populatedState();
  state.quests = questsMock({ claimed: 0, progress: 1 });
  await open(page, state);
  await claimButton(page).click();
  const dialog = page.getByRole("dialog", { name: "Receber recompensa" });
  await expectAdaptiveDialog(page, dialog);
  // Outra aba reivindicou a missão antes da confirmação.
  state.quests.claimed.add("recruit-first-hero");
  await dialog.getByRole("button", { name: "Confirmar recebimento" }).click();

  await expect(dialog.getByRole("alert")).toContainText("Esta missão já foi reivindicada.");
  await expect(dialog.getByText("Nada foi pago agora.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Confirmar recebimento" })).toBeDisabled();
  await expectNoHorizontalOverflow(page);
  await capture(page, "missoes-conflito");
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toBeHidden();

  const card = page.getByRole("region", { name: "Missões" });
  await expect(card.getByTestId("quests-summary")).toHaveText("1 de 10 concluídas");
  await expect(card.getByRole("heading", { name: "A primeira expedição" })).toBeVisible();
  await expect(page.getByRole("banner").getByText("Ouro: 12.480")).toBeVisible();
  expect(state.quests.registered).toEqual([]);
});

test("lista completa: diálogo adaptativo com estados, progresso e missões bloqueadas sem botão", async ({ page }) => {
  const state = populatedState();
  state.quests = questsMock({ claimed: 2, progress: 1 });
  // A missão bloqueada já tem progresso liquidado, visível na lista.
  state.quests.progress["first-craft"] = 1;
  await open(page, state);
  await page.getByRole("button", { name: "Ver todas as missões" }).click();
  const dialog = page.getByRole("dialog", { name: "Missões" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog).toContainText("2 de 10 concluídas");
  const chain = dialog.locator("ol[aria-label='Cadeia de missões'] > li");
  const selector = dialog.getByRole("combobox", { name: "Escolher missão" });
  await expect(selector.getByRole("option")).toHaveCount(10);
  await expect(chain).toHaveCount(1);
  await expect(chain).toContainText("Pronta para receber");
  await expect(chain).toContainText("Progresso: 1/1");
  await selector.selectOption({ index: 0 });
  await expect(chain).toContainText("Concluída");
  await selector.selectOption({ index: 4 });
  await expect(chain).toContainText("Bloqueada");
  await expect(chain).toContainText("Progresso: 1/1");
  await selector.selectOption({ index: 9 });
  await expect(chain).toContainText("Progresso: 0/10");
  await expect(chain).toContainText("Poção de vida menor×10");
  await expect(chain.getByRole("button", { name: "Receber recompensa" })).toHaveCount(0);
  await selector.selectOption({ index: 2 });
  expect(await dialog.locator("[data-dialog-body]").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await capture(page, "missoes-lista");

  // Receber pela lista fecha a lista e abre a confirmação; só um diálogo fica aberto.
  await dialog.getByRole("button", { name: "Receber recompensa" }).click();
  const confirm = page.getByRole("dialog", { name: "Receber recompensa" });
  await expectAdaptiveDialog(page, confirm);
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(confirm.getByText("Pontos bem gastos")).toBeVisible();
  await confirm.getByRole("button", { name: "Confirmar recebimento" }).click();
  await expect(confirm).toBeHidden();
  await expect(page.getByTestId("quests-summary")).toHaveText("3 de 10 concluídas");
  await expect(page.getByRole("region", { name: "Missões" }).getByRole("heading", { name: "Primeira habilidade" })).toBeVisible();
});

test("erro de carga: mostra a falha e carrega ao tentar de novo", async ({ page }) => {
  await mockApi(page, populatedState());
  // O shell lê a cadeia para o atalho do HUD e o cartão lê de novo: as duas primeiras leituras falham.
  let failures = 2;
  await page.route("**/api/quests", (route) => {
    if (failures > 0) {
      failures -= 1;
      return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ statusCode: 500, message: "Erro interno." }) });
    }
    return route.fallback();
  });
  await page.goto("/");
  await page.getByText("Diário de missões", { exact: true }).click();
  const card = page.getByRole("region", { name: "Missões" });
  await expect(card.getByRole("alert")).toContainText("O servidor falhou ao concluir a ação.");
  await expect(card.getByRole("article")).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await capture(page, "missoes-erro");
  await card.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(card.getByRole("heading", { name: "Primeiro herói" })).toBeVisible();
  await expect(card.getByRole("alert")).toHaveCount(0);
});

test("cadeia concluída: o cartão diz isso de forma discreta e a lista segue acessível", async ({ page }) => {
  const state = populatedState();
  state.quests = finishedQuestsMock();
  await open(page, state);
  const card = page.getByRole("region", { name: "Missões" });
  await expect(card.getByTestId("quests-summary")).toHaveText("10 de 10 concluídas");
  await expect(card.getByTestId("quests-finished")).toHaveText("Todas as 10 missões da cadeia foram concluídas.");
  await expect(card.getByRole("article")).toHaveCount(0);
  await expect(claimButton(page)).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await capture(page, "missoes-cadeia-concluida");

  await card.getByRole("button", { name: "Ver todas as missões" }).click();
  const dialog = page.getByRole("dialog", { name: "Missões" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByRole("option", { name: /Concluída/ })).toHaveCount(10);
  await expect(dialog.getByText("Concluída", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Receber recompensa" })).toHaveCount(0);
});

test("missão em andamento leva à tela onde é cumprida, pelo cartão e pela lista", async ({ page }) => {
  const state = populatedState();
  state.quests = questsMock({ claimed: 2 });
  await open(page, state);
  const card = page.getByRole("region", { name: "Missões" });
  const link = card.getByRole("link", { name: "Ir para Atributos" });
  // O herói com pontos livres é quem abre.
  await expect(link).toHaveAttribute("href", `/equipe/${ids.warrior}?aba=atributos`);

  await card.getByRole("button", { name: "Ver todas as missões" }).click();
  const dialog = page.getByRole("dialog", { name: "Missões" });
  const selector = dialog.getByRole("combobox", { name: "Escolher missão" });
  // Só a missão em andamento oferece o atalho: concluídas e bloqueadas não.
  await selector.selectOption({ index: 0 });
  await expect(dialog.getByRole("link")).toHaveCount(0);
  await selector.selectOption({ index: 5 });
  await expect(dialog.getByRole("link")).toHaveCount(0);
  await selector.selectOption({ index: 2 });
  expect(await dialog.locator("[data-dialog-body]").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await expectNoHorizontalOverflow(page);
  await capture(page, "missoes-lista-ir");
  await dialog.getByRole("link", { name: "Ir para Atributos" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/equipe/${ids.warrior}\\?aba=atributos$`));
  await expect(page.getByRole("tab", { name: /Atributos/ })).toHaveAttribute("aria-selected", "true");
});

test("cada missão da cadeia aponta o próprio destino; pronta ou desconhecida não tem atalho", async ({ page }) => {
  const state = populatedState();
  await mockApi(page, state);
  const destinations = [
    ["Ir para Heróis", "/equipe"],
    ["Ir para o Mundo", "/expedicoes"],
    ["Ir para Atributos", `/equipe/${ids.warrior}?aba=atributos`],
    ["Ir para Habilidades", `/equipe/${ids.warrior}?aba=habilidades`],
    ["Ir para Fabricação", "/profissoes?aba=fabricacao"],
    ["Ir para o Mercador", "/capital?npc=mercador"],
    ["Ir para o Mercado", "/mercado?aba=vender"],
    ["Ir para o Mundo", "/expedicoes"],
    ["Ir para a Arena", "/arena"],
    ["Ir para o Mundo", "/expedicoes"],
  ] as const;
  const card = page.getByRole("region", { name: "Missões" });
  for (const [claimed, [name, href]] of destinations.entries()) {
    state.quests = questsMock({ claimed });
    await page.goto("/");
    await page.getByText("Diário de missões", { exact: true }).click();
    await expect(card.getByText(`Missão ${claimed + 1} de 10`)).toBeVisible();
    await expect(card.getByRole("link", { name })).toHaveAttribute("href", href);
    await expect(card.getByRole("link")).toHaveCount(1);
  }

  state.quests = questsMock({ claimed: 0, progress: 1 });
  await page.goto("/");
  await page.getByText("Diário de missões", { exact: true }).click();
  await expect(claimButton(page)).toBeVisible();
  await expect(card.getByRole("link")).toHaveCount(0);
});

test("missão com identificador desconhecido não mostra atalho", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.route("**/api/quests", (route) => route.fulfill({ json: {
    version: "quests-0.1.0-experimental.1",
    quests: [{
      id: "future-quest", order: 1, title: "Missão futura", description: "Ainda sem tela própria.",
      objective: { kind: "character-count" }, target: 1, current: 0, state: "active", reward: { gold: "1", stacks: [] },
    }],
  } }));
  await page.goto("/");
  await page.getByText("Diário de missões", { exact: true }).click();
  const card = page.getByRole("region", { name: "Missões" });
  await expect(card.getByRole("heading", { name: "Missão futura" })).toBeVisible();
  await expect(card.getByRole("link")).toHaveCount(0);
});
