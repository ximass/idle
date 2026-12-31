import { expect, type Page, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow, goldBalance, isSheetLayout, panelOf } from "./helpers";
import { emptyState, ids, mockApi, populatedState, runningActivity } from "./mock-api";

async function openPrimaryNav(page: Page, name: string): Promise<void> {
  await page.getByRole("navigation", { name: "Principal" }).filter({ visible: true }).getByRole("link", { name }).click();
}

test("acesso: entrar e criar conta", async ({ page }) => {
  const state = emptyState();
  state.authenticated = false;
  await mockApi(page, state);
  await page.goto("/");
  await expect(page).toHaveURL(/\/entrar$/);
  await expect(page.getByRole("heading", { name: "RPG Idle Medieval" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "01-entrar");

  await page.getByRole("tab", { name: "Criar conta" }).click();
  const username = page.getByLabel("Nome de usuário");
  await expect(page.getByText(/De 3 a 16 caracteres: letras, números e _/)).toBeVisible();
  await page.getByRole("button", { name: "Criar conta" }).last().click();
  await expect(page.getByText("Informe um e-mail válido.")).toBeVisible();
  await expect(username).toHaveAttribute("aria-invalid", "true");
  await expectNoHorizontalOverflow(page);
  await capture(page, "02-criar-conta-erros");

  await page.getByLabel("E-mail").fill("aventura@example.test");
  await page.getByLabel("Senha", { exact: true }).fill("uma frase longa de acesso");
  const submit = page.getByRole("button", { name: "Criar conta" }).last();
  for (const invalid of ["ab", "nome-com-hifen", "acentuação", "a".repeat(17), "com espaço"]) {
    await username.fill(invalid);
    await submit.click();
    await expect(username, invalid).toHaveAttribute("aria-invalid", "true");
  }
  expect(state.registrations ?? []).toEqual([]);
  await expect(page).toHaveURL(/\/entrar$/);

  await username.fill("Ocupado");
  await submit.click();
  await expect(page.getByRole("alert")).toHaveText("Nome de usuário já em uso.");
  await username.fill("Admin");
  await submit.click();
  await expect(page.getByRole("alert")).toHaveText("Este nome de usuário é reservado.");
  await expectNoHorizontalOverflow(page);
  await capture(page, "02-criar-conta-recusada");

  await username.fill("Aventureiro_01");
  await submit.click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Acampamento" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Primeiros passos" })).toBeVisible();
  expect(state.registrations?.at(-1)).toEqual({
    email: "aventura@example.test", username: "Aventureiro_01", password: "uma frase longa de acesso",
  });
  await expectNoHorizontalOverflow(page);
  await capture(page, "03-inicio-vazio");
  await openPrimaryNav(page, "Mundo");
  await expect(page.getByRole("heading", { name: "Sua equipe começa aqui" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "03-expedicoes-vazias");
});

test("expedições, histórico de drops e ficha acessível por Heróis", async ({ page }) => {
  const state = populatedState();
  state.activities = [runningActivity(ids.warrior, 0)];
  await mockApi(page, state);
  await page.goto("/");
  // O histórico de drops fica no HUD do palco: abre como diálogo adaptativo em qualquer largura.
  const open = page.getByRole("button", { name: "Ver drops", exact: true });
  await open.click();
  const drops = page.getByRole("dialog", { name: "Drops recentes" });
  await expectAdaptiveDialog(page, drops);
  await expect(drops.getByText("Os itens obtidos em expedições e dungeons aparecem aqui.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drops).toBeHidden();
  await expect(open).toBeFocused();

  await openPrimaryNav(page, "Mundo");
  await expect(page).toHaveURL(/\/expedicoes$/);
  const expeditions = page.getByRole("region", { name: "Expedições" });
  await expect(expeditions.getByRole("link", { name: "Ver expedição de Guerreiro" })).toBeVisible();
  await expect(expeditions.getByRole("button", { name: "Iniciar atividade de Mago" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Pendências|Inventário/ })).toHaveCount(0);
  await expect(goldBalance(page, "12.480")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "04-expedicoes");

  await expect(page.getByRole("button", { name: "Expandir equipe" })).toHaveCount(0);
  await openPrimaryNav(page, "Heróis");
  await panelOf(page).getByRole("link", { name: /^Guerreiro, nível/ }).click();
  await expect(page).toHaveURL(new RegExp(`/equipe/${ids.warrior}\\?aba=equipamento$`));
  await expect(page.getByRole("heading", { name: "Guerreiro" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Equipamento", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tab", { name: "Atividade" })).toHaveCount(0);
  await expect(page.getByRole("figure", { name: "Campo de batalha" })).toHaveCount(0);
});

test("recrutar personagem", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/equipe");
  await page.getByRole("button", { name: /Recrutar personagem/ }).first().click();
  const dialog = page.getByRole("dialog", { name: "Recrutar personagem" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByRole("radio", { name: /Guerreiro/ })).toBeDisabled();
  await expect(dialog.getByRole("radio")).toHaveCount(6);
  await expect(dialog.getByRole("radio", { name: /Arqueiro/ })).toBeEnabled();
  await expect(dialog.getByRole("radio", { name: /Ladino/ })).toBeEnabled();
  await capture(page, "05-recrutar");

  await expect(dialog.getByRole("textbox")).toHaveCount(0);
  await dialog.getByText("Paladino", { exact: true }).click();
  await expect(dialog.getByRole("radio", { name: /Paladino/ })).toBeChecked();
  expect(await dialog.locator("[data-dialog-body]").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await expectNoHorizontalOverflow(page);
  await capture(page, "05-recrutar-paladino");
  await dialog.getByRole("button", { name: "Recrutar" }).click();
  await expect(page).toHaveURL(/\/equipe\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { name: "Paladino" })).toBeVisible();
});

test("personagem: distribuir atributos", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto(`/equipe/${ids.warrior}?aba=atributos`);
  await expect(page.getByRole("heading", { name: "Guerreiro" })).toBeVisible();
  const tabs = page.getByRole("tablist", { name: "Seções do personagem" });
  expect(await tabs.evaluate(async (element) => {
    await document.fonts.ready;
    return element.scrollWidth - element.clientWidth;
  })).toBe(0);
  await page.getByRole("button", { name: "Adicionar ponto em Força" }).click();
  await page.getByRole("button", { name: "Adicionar ponto em Vitalidade" }).click();
  const panel = page.getByRole("tabpanel");
  await expect(panel.getByText("1 ponto livre", { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "06-personagem-atributos");

  await page.getByRole("button", { name: "Aplicar 2 pontos" }).click();
  await expect(page.getByRole("button", { name: /Aplicar/ })).toHaveCount(0);
  await expect(panel.getByText("1 ponto livre", { exact: true })).toBeVisible();
  await expect(panel.getByText("23", { exact: true })).toBeVisible();
});

test("personagem: equipamento e diálogo do espaço", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto(`/equipe/${ids.mage}?aba=equipamento`);
  await expect(page.getByRole("tab", { name: "Equipamento" })).toHaveAttribute("aria-selected", "true");
  const portrait = page.getByRole("img", { name: "Visual de Mago" });
  await expect(portrait.locator('[data-layer="mage"]')).toBeVisible();
  await expect(portrait.locator('[data-layer="apprentice-staff"]')).toBeVisible();
  const boots = portrait.locator('[data-layer="training-boots"]');
  await expect(boots).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await capture(page, "07-personagem-equipamento");

  await page.getByRole("button", { name: /Pés\s*Vazio/ }).click();
  const dialog = page.getByRole("dialog", { name: "Pés" });
  await expectAdaptiveDialog(page, dialog);
  await capture(page, "08-dialogo-espaco");

  await dialog.getByRole("list", { name: "Equipamentos livres" }).getByRole("button", { name: /Botas de treino/ }).click();
  // No desktop a prévia fica ao lado da lista; no celular a linha abre o diálogo de detalhes.
  const offer = isSheetLayout(page) ? page.getByRole("dialog", { name: "Botas de treino", exact: true }) : dialog;
  await offer.getByRole("button", { name: "Equipar", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: /Pés\s*Botas de treino/ })).toBeVisible();
  await expect(boots).toBeVisible();
  await capture(page, "07-personagem-botas");
  await page.getByRole("button", { name: /Pés\s*Botas de treino/ }).click();
  await dialog.getByRole("button", { name: "Remover" }).click();
  await expect(boots).toHaveCount(0);
  await page.getByRole("button", { name: /Mão principal\s*Cajado de aprendiz/ }).click();
  await page.getByRole("dialog", { name: "Mão principal" }).getByRole("button", { name: "Remover" }).click();
  await expect(portrait.locator('[data-layer="apprentice-staff"]')).toHaveCount(0);
});

test("inventário e comparação de item", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/inventario");
  await expect(page.getByRole("button", { name: /Presa de javali/ })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "09-inventario");

  await page.getByRole("button", { name: /Botas de treino\s*Comum\s*\+20 Vida máxima, \+4 Defesa física\s*Pés, livre/ }).click();
  const dialog = page.getByRole("dialog", { name: "Botas de treino" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByText("Guerreiro")).toBeVisible();
  await capture(page, "10-dialogo-item");

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  const rarity = page.getByRole("combobox", { name: "Raridade" });
  await rarity.selectOption("common");
  await expect(page.getByRole("button", { name: /Botas de treino.*Pés, livre/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Presa de javali/ })).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await capture(page, "09-inventario-raridade");

  await page.getByText("Consumíveis").click();
  await expect(page.getByText("Nenhum item corresponde aos filtros selecionados.")).toBeVisible();
  await rarity.selectOption("all");
  await expect(page.getByRole("button", { name: /Poção de vida menor/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Presa de javali/ })).toHaveCount(0);
});

test("equipamento fora do catálogo aparece como indisponível sem afetar o restante", async ({ page }) => {
  const state = populatedState();
  state.inventory = {
    ...state.inventory,
    unavailableEquipment: [{
      id: "019ac9ef-0000-7000-8000-000000000031", definitionId: "removed-sword", definitionVersion: "inventory-9.9.9", rarity: "rare", enhancementLevel: 0, equipped: null,
    }],
  };
  await mockApi(page, state);
  await page.goto("/inventario");
  await page.getByRole("radiogroup", { name: "Filtrar itens" }).getByText("Materiais", { exact: true }).click();
  await expect(page.getByRole("button", { name: /Presa de javali/ })).toBeVisible();
  await page.getByText("Equipamentos", { exact: true }).click();
  const rareItem = page.getByRole("button", { name: /Item indisponível\s*Raro/ });
  const equipmentCards = page.getByRole("list").filter({ has: rareItem }).getByRole("button");
  const order = page.getByRole("combobox", { name: "Ordenar equipamentos" });
  await expect(order).toHaveValue("recent");
  await expect(equipmentCards.last()).toHaveAccessibleName(/Item indisponível/);
  await order.selectOption("rarity");
  await expect(equipmentCards.first()).toHaveAccessibleName(/Item indisponível/);
  await order.selectOption("recent");
  await expect(equipmentCards.last()).toHaveAccessibleName(/Item indisponível/);

  await page.getByRole("combobox", { name: "Raridade" }).selectOption("rare");
  await expect(page.getByRole("button", { name: /Botas de treino/ })).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await expect(rareItem).toHaveCSS("background-color", "rgb(84, 138, 212)");
  await capture(page, "09-inventario-raro");
  await rareItem.click();
  const dialog = page.getByRole("dialog", { name: "Item indisponível" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByText(/não consta no catálogo/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Equipar" })).toHaveCount(0);
});

test("dispensar personagem pede confirmação", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto(`/equipe/${ids.mage}`);
  await page.getByRole("tab", { name: "Resumo" }).click();
  await page.getByRole("button", { name: "Dispensar Mago" }).click();
  const dialog = page.getByRole("dialog", { name: "Dispensar Mago?" });
  await expectAdaptiveDialog(page, dialog);
  expect(await dialog.locator("[data-dialog-body]").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await capture(page, "11-dispensar");
  await dialog.getByRole("button", { name: "Dispensar Mago" }).click();
  await expect(page).toHaveURL(/\/equipe$/);
  await expect(page.getByRole("main").getByRole("link", { name: /^Mago/ })).toHaveCount(0);
});

test("menu Mais e saída da conta", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/");
  // Abaixo de 48rem o dock tem "Mais"; a partir daí o HUD tem "Conta". Ambos abrem o mesmo diálogo adaptativo.
  const name = isSheetLayout(page) ? "Mais" : "Conta";
  await page.getByRole("button", { name, exact: true }).click();
  const dialog = page.getByRole("dialog", { name });
  await expectAdaptiveDialog(page, dialog);
  await capture(page, "12-mais");
  await dialog.getByRole("button", { name: "Sair da conta" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
});

test("navegação principal", async ({ page }) => {
  const state = populatedState();
  state.activities = [runningActivity(ids.warrior, 0), {
    ...runningActivity(ids.mage, 0), finishedAt: new Date().toISOString(), endReason: "death",
  }];
  await mockApi(page, state);
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Principal" });
  const expeditionNav = nav.getByRole("link", { name: "Mundo" });
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Sua equipe agora" })).toBeVisible();
  await openPrimaryNav(page, "Mundo");
  await expect(page).toHaveURL(/\/expedicoes$/);
  await expect(expeditionNav).toHaveAttribute("aria-current", "page");
  await panelOf(page).getByRole("link", { name: "Ver expedição de Guerreiro" }).click();
  await expect(page).toHaveURL(new RegExp(`/expedicoes/${ids.warrior}$`));
  // A batalha é o palco: o painel do mapa se fecha e o canvas ocupa a tela.
  await expect(panelOf(page)).toHaveCount(0);
  await expect(expeditionNav).toHaveAttribute("aria-current", "page");
  await expect(main.getByRole("figure", { name: "Campo de batalha" })).toBeVisible();
  await expect(main.getByRole("tab")).toHaveCount(0);
  await openPrimaryNav(page, "Mundo");
  await expect(expeditionNav).toHaveAttribute("aria-current", "page");
  await panelOf(page).getByRole("link", { name: "Ver expedição de Mago" }).click();
  await expect(page).toHaveURL(new RegExp(`/expedicoes/${ids.mage}$`));
  await expect(main.getByRole("heading", { name: "Última atividade" })).toBeVisible();
  await expect(main.getByLabel("Destino", { exact: true })).toHaveValue("green-fields");
  await expectNoHorizontalOverflow(page);
  await capture(page, "14-expedicao-encerrada");
  await openPrimaryNav(page, "Heróis");
  await expect(page).toHaveURL(/\/equipe$/);
  await expectNoHorizontalOverflow(page);
  await capture(page, "13-equipe");
  await openPrimaryNav(page, "Bolsa");
  await expect(page).toHaveURL(/\/inventario$/);
});

test("o username da conta aparece na área da conta", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/");
  const name = isSheetLayout(page) ? "Mais" : "Conta";
  await page.getByRole("button", { name, exact: true }).click();
  const dialog = page.getByRole("dialog", { name });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByTestId("account-username")).toHaveText("Aventureiro_01");
  await capture(page, "03-conta-username");
  await expectNoHorizontalOverflow(page);
});
