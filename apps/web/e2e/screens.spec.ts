import { expect, type Page, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow, isSheetLayout } from "./helpers";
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
  await expect(page.getByRole("heading", { name: "Início" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Primeiros passos" })).toBeVisible();
  expect(state.registrations?.at(-1)).toEqual({
    email: "aventura@example.test", username: "Aventureiro_01", password: "uma frase longa de acesso",
  });
  await expectNoHorizontalOverflow(page);
  await capture(page, "03-inicio-vazio");
  await openPrimaryNav(page, "Expedições");
  await expect(page.getByRole("heading", { name: "Sua equipe começa aqui" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "03-expedicoes-vazias");
});

test("expedições e expansão da equipe", async ({ page }) => {
  const state = populatedState();
  state.activities = [runningActivity(ids.warrior, 0)];
  await mockApi(page, state);
  await page.goto("/expedicoes");
  const expeditions = page.getByRole("region", { name: "Expedições" });
  await expect(expeditions.getByRole("link", { name: "Ver expedição de Aldric Pedraferro" })).toBeVisible();
  await expect(expeditions.getByRole("button", { name: "Iniciar atividade de Lyra" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Pendências|Inventário/ })).toHaveCount(0);
  await expect(page.getByRole("banner").getByText("Ouro: 12.480")).toBeVisible();
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error("Viewport sem geometria.");
  const summary = page.getByRole("complementary", { name: "Equipe" });
  if (viewport.width >= 1280) {
    await expect(summary.getByText("Guerreiro, nível 4")).toBeVisible();
    await expect(summary.getByText(/Vida|Mana|pontos livres/)).toHaveCount(0);
  } else {
    await expect(summary).toBeHidden();
  }
  await expectNoHorizontalOverflow(page);
  await capture(page, "04-expedicoes");

  const expand = page.getByRole("button", { name: "Expandir equipe" });
  await expand.click();
  const team = page.getByRole("dialog", { name: "Sua equipe" });
  await expect(team.getByText("3 pontos livres")).toBeVisible();
  if (isSheetLayout(page)) {
    await expectAdaptiveDialog(page, team);
  } else {
    const box = await team.boundingBox();
    if (box === null) throw new Error("Painel sem geometria.");
    expect(box.width).toBeLessThan(viewport.width);
    expect(Math.abs(viewport.width - box.x - box.width)).toBeLessThanOrEqual(1);
    expect(box.y).toBe(0);
    expect(box.height).toBe(viewport.height);
    await expectNoHorizontalOverflow(page);
  }
  await capture(page, "04-equipe-expandida");

  await page.keyboard.press("Escape");
  await expect(team).toBeHidden();
  await expect(expand).toBeFocused();
  await expand.click();
  await team.getByRole("button", { name: /Recrutar personagem/ }).click();
  await expect(team).toBeHidden();
  const recruit = page.getByRole("dialog", { name: "Recrutar personagem" });
  await expect(recruit).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(recruit).toBeHidden();
  await expand.click();
  await team.getByRole("link", { name: /Aldric Pedraferro/ }).click();
  await expect(team).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/equipe/${ids.warrior}$`));
  await expect(page.getByRole("heading", { name: "Aldric Pedraferro" })).toBeVisible();
  await expect(page.getByRole("tab", { name: /Atributos/ })).toHaveAttribute("aria-selected", "true");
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

  await dialog.getByLabel("Nome").fill("Bento da Aurora");
  await dialog.getByText("Paladino", { exact: true }).click();
  await expect(dialog.getByRole("radio", { name: /Paladino/ })).toBeChecked();
  await expectNoHorizontalOverflow(page);
  await capture(page, "05-recrutar-paladino");
  await dialog.getByRole("button", { name: "Recrutar" }).click();
  await expect(page).toHaveURL(/\/equipe\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { name: "Bento da Aurora" })).toBeVisible();
});

test("personagem: distribuir atributos", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto(`/equipe/${ids.warrior}?aba=atributos`);
  await expect(page.getByRole("heading", { name: "Aldric Pedraferro" })).toBeVisible();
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
  const portrait = page.getByRole("img", { name: "Visual de Lyra" });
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

  await dialog.getByRole("button", { name: "Equipar" }).click();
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
  await expect(dialog.getByText("Aldric Pedraferro")).toBeVisible();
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
  await page.getByRole("button", { name: "Dispensar Lyra" }).click();
  const dialog = page.getByRole("dialog", { name: "Dispensar Lyra?" });
  await expectAdaptiveDialog(page, dialog);
  await capture(page, "11-dispensar");
  await dialog.getByRole("button", { name: "Dispensar Lyra" }).click();
  await expect(page).toHaveURL(/\/equipe$/);
  await expect(page.getByText("Lyra")).toHaveCount(0);
});

test("menu Mais e saída da conta", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/");
  if (isSheetLayout(page)) {
    await page.getByRole("button", { name: "Mais" }).click();
    const dialog = page.getByRole("dialog", { name: "Mais" });
    await expectAdaptiveDialog(page, dialog);
    await capture(page, "12-mais");
    await dialog.getByRole("button", { name: "Sair da conta" }).click();
  } else {
    await page.getByRole("button", { name: "Sair" }).click();
  }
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
  const expeditionNav = nav.getByRole("link", { name: "Expedições" });
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Sua equipe agora" })).toBeVisible();
  await openPrimaryNav(page, "Expedições");
  await expect(page).toHaveURL(/\/expedicoes$/);
  await expect(expeditionNav).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "Ver expedição de Aldric Pedraferro" }).click();
  await expect(page).toHaveURL(new RegExp(`/expedicoes/${ids.warrior}$`));
  await expect(expeditionNav).toHaveAttribute("aria-current", "page");
  await expect(main.getByRole("figure", { name: "Campo de batalha" })).toBeVisible();
  await expect(main.getByRole("tab")).toHaveCount(0);
  await main.getByRole("link", { name: "Expedições" }).click();
  await page.getByRole("link", { name: "Ver expedição de Lyra" }).click();
  await expect(page).toHaveURL(new RegExp(`/expedicoes/${ids.mage}$`));
  await expect(main.getByRole("heading", { name: "Última atividade" })).toBeVisible();
  await expect(main.getByRole("radio", { name: /Campos Verdes/ })).toBeChecked();
  await expectNoHorizontalOverflow(page);
  await capture(page, "14-expedicao-encerrada");
  await openPrimaryNav(page, "Equipe");
  await expect(page).toHaveURL(/\/equipe$/);
  await expectNoHorizontalOverflow(page);
  await capture(page, "13-equipe");
  await openPrimaryNav(page, "Inventário");
  await expect(page).toHaveURL(/\/inventario$/);
});

test("o username da conta aparece na área da conta", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/");
  if (isSheetLayout(page)) {
    await page.getByRole("button", { name: "Mais" }).click();
    const more = page.getByRole("dialog", { name: "Mais" });
    await expectAdaptiveDialog(page, more);
    await expect(more.getByTestId("account-username")).toHaveText("Aventureiro_01");
    await capture(page, "03-conta-username");
  } else {
    await expect(page.getByTestId("account-username").filter({ visible: true })).toHaveText("Aventureiro_01");
  }
  await expectNoHorizontalOverflow(page);
});
