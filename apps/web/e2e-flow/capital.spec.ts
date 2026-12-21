import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { goldBalance, panelOf } from "../e2e/helpers";

/**
 * Aprimoramento e reciclagem com API e banco reais (M4.02): o pó só vem da reciclagem e o ouro inicial, da venda ao
 * Mercador. A conta recruta três personagens, libera duas armas iniciais (uma vendida, outra reciclada) e usa o pó e o ouro
 * para aprimorar a espada equipada, cuja primeira etapa tem 100% de chance.
 */
test("vende, recicla e aprimora com a API real", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Criar conta" }).click();
  await page.getByLabel("E-mail").fill(`capital-${randomUUID()}@example.test`);
  await page.getByLabel("Nome de usuário").fill(`u${randomUUID().replaceAll("-", "").slice(0, 12)}`);
  await page.getByLabel("Senha", { exact: true }).fill("uma frase longa para testar a capital");
  await page.getByRole("button", { name: "Criar conta" }).last().click();
  await expect(page.getByRole("heading", { name: "Acampamento" })).toBeVisible();

  for (const className of ["Guerreiro", "Arqueiro", "Mago"] as const) {
    await page.goto("/equipe");
    await panelOf(page).getByRole("button", { name: /Recrutar personagem/ }).first().click();
    const recruit = page.getByRole("dialog", { name: "Recrutar personagem" });
    await recruit.getByText(className, { exact: true }).click();
    await recruit.getByRole("button", { name: "Recrutar", exact: true }).click();
    await expect(page.getByRole("heading", { name: className })).toBeVisible();
  }

  // Libera o arco da arqueira e o cajado do mago: as armas iniciais voltam livres ao inventário.
  await page.goto("/inventario");
  for (const [item, owner] of [["Arco de treino", "Arqueiro"], ["Cajado de aprendiz", "Mago"]] as const) {
    await page.getByRole("button", { name: new RegExp(`${item}.*Com ${owner}`) }).click();
    const dialog = page.getByRole("dialog", { name: item });
    await dialog.getByRole("button", { name: `Remover de ${owner}` }).click();
    await expect(dialog.getByRole("heading", { name: "Equipar em" })).toBeVisible();
    await page.keyboard.press("Escape");
  }
  await expect(page.getByRole("button", { name: /Arco de treino.*livre/ })).toBeVisible();

  // Navegação pela interface: menu Mais no celular e a lateral no desktop.
  if ((page.viewportSize()?.width ?? 0) < 768) {
    await page.getByRole("button", { name: "Mais" }).click();
    await page.getByRole("dialog", { name: "Mais" }).getByRole("link", { name: "Capital" }).click();
  } else {
    await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Capital" }).click();
  }
  const main = page.getByRole("main");
  await expect(page.getByRole("heading", { name: "Capital", level: 1 })).toBeVisible();

  // Mercador: o arco livre rende ouro; os equipados não aparecem.
  await main.getByRole("tab", { name: "Mercador" }).click();
  await main.getByRole("button", { name: "Equipamentos", exact: true }).click();
  const gear = main.getByRole("list", { name: "Equipamentos livres" });
  await expect(gear.getByRole("listitem").first()).toBeVisible();
  const bow = gear.getByRole("checkbox", { name: /Vender: Arco de treino/ });
  if (!await bow.isVisible()) {
    await main.getByRole("navigation", { name: "Equipamentos para vender" }).getByRole("button", { name: /próxima/i }).click();
  }
  await bow.check();
  await main.getByRole("button", { name: "Vender escolhidos" }).click();
  const sale = page.getByRole("dialog", { name: "Confirmar venda" });
  await expect(sale.getByTestId("merchant-total")).toHaveText("6 de ouro");
  await sale.getByRole("button", { name: "Confirmar venda" }).click();
  await expect(sale).toBeHidden();
  await expect(main.getByRole("status").filter({ hasText: "Venda concluída: você recebeu 6 de ouro." })).toBeVisible();
  await expect(goldBalance(page, "6")).toBeVisible();

  // Ferreiro, reciclagem: o cajado livre rende pó; a prévia vem do servidor.
  await main.getByRole("tab", { name: "Ferreiro" }).click();
  await main.getByRole("radiogroup", { name: "Serviço do Ferreiro" }).getByText("Reciclagem", { exact: true }).click();
  const list = main.getByRole("list", { name: "Equipamentos da conta" });
  await expect(list.getByRole("listitem").first()).toBeVisible();
  const recyclingPages = main.getByRole("navigation", { name: "Equipamentos para reciclar" });
  const next = recyclingPages.getByRole("button", { name: /próxima/i });
  const previous = recyclingPages.getByRole("button", { name: /anterior/i });
  const sword = list.getByRole("checkbox", { name: /Reciclar: Espada de treino/ });
  if (!await sword.isVisible()) await next.click();
  await expect(sword).toBeDisabled();
  const staff = list.getByRole("checkbox", { name: /Reciclar: Cajado de aprendiz/ });
  if (!await staff.isVisible()) {
    if (await next.isEnabled()) await next.click();
    else await previous.click();
  }
  await staff.check();
  await main.getByRole("button", { name: "Ver prévia" }).click();
  const recycle = page.getByRole("dialog", { name: "Reciclar itens escolhidos" });
  await expect(recycle.getByTestId("recycling-total")).toHaveText("3");
  await recycle.getByRole("button", { name: "Reciclar 1 item" }).click();
  await expect(recycle.getByRole("status")).toContainText("1 item foi destruído e você recebeu 3 de pó de aprimoramento.");
  await recycle.getByRole("button", { name: "Concluir" }).click();

  // Ferreiro, aprimoramento: a espada equipada sobe para +1 (100% de chance), sem expedição para encerrar.
  await main.getByRole("radiogroup", { name: "Serviço do Ferreiro" }).getByText("Aprimoramento", { exact: true }).click();
  await main.getByRole("button", { name: "Aprimorar: Espada de treino" }).click();
  const enhance = page.getByRole("dialog", { name: "Aprimorar: Espada de treino" });
  await expect(enhance.getByText("Equipado em Guerreiro, mão principal.")).toBeVisible();
  await expect(enhance.getByTestId("enhancement-chance")).toContainText("100%");
  await expect(enhance.getByText("Precisa de 5, tem 6.")).toBeVisible();
  await expect(enhance.getByText("Precisa de 2, tem 3.")).toBeVisible();
  await expect(enhance.getByTestId("enhancement-risk")).toBeVisible();
  await enhance.getByRole("button", { name: "Tentar aprimorar para +1" }).click();
  await expect(enhance.getByRole("status").filter({ has: page.getByRole("heading", { name: "Sucesso" }) }))
    .toContainText("Espada de treino subiu de +0 para +1.");
  await enhance.getByRole("button", { name: "Ver tentativa" }).click();
  await expect(enhance.getByText("Precisa de 8, tem 1.")).toBeVisible();
  await expect(enhance.getByRole("alert")).toContainText("Ouro ou pó insuficiente");
  await expect(enhance.getByRole("button", { name: "Tentar aprimorar para +2" })).toBeDisabled();
  await enhance.getByRole("button", { name: "Voltar" }).click();

  // O nível persiste na API: aparece no inventário depois de recarregar.
  await page.goto("/inventario");
  await expect(page.getByRole("button", { name: /Espada de treino\s*\+1\s*Comum/ })).toBeVisible();
  await panelOf(page).getByRole("radiogroup", { name: "Filtrar itens" }).getByText("Materiais", { exact: true }).click();
  await expect(page.getByRole("button", { name: /Pó de aprimoramento\s*1 unidades/ })).toBeVisible();
  await expect(goldBalance(page, "1")).toBeVisible();
});
