import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { goldBalance, panelOf } from "../e2e/helpers";

async function register(page: Page, prefix: string): Promise<string> {
  const username = `${prefix}${randomUUID().replaceAll("-", "").slice(0, 10)}`;
  await page.goto("/");
  await page.getByRole("tab", { name: "Criar conta" }).click();
  await page.getByLabel("E-mail").fill(`${username}-${randomUUID()}@example.test`);
  await page.getByLabel("Nome de usuário").fill(username);
  await page.getByLabel("Senha", { exact: true }).fill("uma frase longa para testar o mercado");
  await page.getByRole("button", { name: "Criar conta" }).last().click();
  await expect(page.getByRole("heading", { name: "Acampamento" })).toBeVisible();
  return username;
}

async function recruit(page: Page, className: string): Promise<void> {
  await page.goto("/equipe");
  await panelOf(page).getByRole("button", { name: /Recrutar personagem/ }).first().click();
  const dialog = page.getByRole("dialog", { name: "Recrutar personagem" });
  await dialog.getByText(className, { exact: true }).click();
  await dialog.getByRole("button", { name: "Recrutar", exact: true }).click();
  await expect(page.getByRole("heading", { name: className })).toBeVisible();
}

/**
 * Mercado entre contas com API e banco reais (M4.03): uma conta anuncia a espada inicial e outra, que levanta ouro vendendo
 * uma arma ao Mercador, a compra. O vendedor vê a venda no histórico, com taxa e líquido, e recebe o ouro.
 */
test("anuncia, outra conta compra e o vendedor vê a venda", async ({ page, browser, baseURL, viewport, isMobile, hasTouch }) => {
  const seller = await register(page, "v");
  await recruit(page, "Guerreiro");

  // O vendedor desequipa a espada e a anuncia pelo diálogo do item.
  await page.goto("/inventario");
  await page.getByRole("button", { name: /Espada de treino.*Com Guerreiro/ }).click();
  const item = page.getByRole("dialog", { name: "Espada de treino" });
  await item.getByRole("button", { name: "Remover de Guerreiro" }).click();
  await expect(item.getByRole("heading", { name: "Equipar em" })).toBeVisible();
  await item.getByRole("button", { name: "Anunciar no Mercado" }).click();
  const listing = page.getByRole("dialog", { name: "Anunciar: Espada de treino" });
  await listing.getByLabel("Preço por unidade").fill("5");
  await expect(listing.getByTestId("listing-fee")).toHaveText("1 de ouro");
  await expect(listing.getByTestId("listing-net")).toHaveText("4 de ouro");
  await listing.getByRole("radiogroup", { name: "Duração do anúncio" }).getByText("1 dia", { exact: true }).click();
  await listing.getByRole("button", { name: "Anunciar", exact: true }).click();
  await expect(page).toHaveURL(/\/mercado\?aba=anuncios$/);
  await expect(page.getByTestId("market-notice")).toContainText("Taxa de 5%: 1 de ouro. Você recebe 4 de ouro se vender tudo.");
  const mine = page.getByRole("list", { name: "Seus anúncios" }).locator(":scope > li");
  await expect(mine).toHaveCount(1);
  await expect(mine.getByTestId("listing-status")).toHaveText("Ativo");

  // Outra conta, em outro contexto: ganha 6 de ouro vendendo o arco ao Mercador e compra a espada por 5.
  const context = await browser.newContext({
    baseURL: baseURL ?? "", viewport, isMobile, hasTouch, locale: "pt-BR", timezoneId: "America/Sao_Paulo", colorScheme: "dark",
  });
  try {
    const other = await context.newPage();
    const buyer = await register(other, "c");
    await recruit(other, "Guerreiro");
    await recruit(other, "Arqueiro");
    await other.goto("/inventario");
    await other.getByRole("button", { name: /Arco de treino.*Com Arqueiro/ }).click();
    const bow = other.getByRole("dialog", { name: "Arco de treino" });
    await bow.getByRole("button", { name: "Remover de Arqueiro" }).click();
    await expect(bow.getByRole("heading", { name: "Equipar em" })).toBeVisible();
    await other.keyboard.press("Escape");

    await other.goto("/capital?npc=mercador");
    await other.getByRole("main").getByRole("button", { name: "Equipamentos", exact: true }).click();
    const gear = other.getByRole("main").getByRole("list", { name: "Equipamentos livres" });
    await gear.getByRole("checkbox", { name: /Vender: Arco de treino/ }).check();
    await other.getByRole("main").getByRole("button", { name: "Vender escolhidos" }).click();
    const sale = other.getByRole("dialog", { name: "Confirmar venda" });
    await sale.getByRole("button", { name: "Confirmar venda" }).click();
    await expect(sale).toBeHidden();
    await expect(goldBalance(other, "6")).toBeVisible();

    await other.goto("/mercado");
    const row = other.getByRole("main").getByRole("list", { name: "Anúncios à venda" }).locator(":scope > li").filter({ hasText: `Vendedor: ${seller}` });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Espada de treino");
    await row.getByRole("button", { name: "Comprar: Espada de treino" }).click();
    const purchase = other.getByRole("dialog", { name: "Comprar equipamento" });
    await expect(purchase.getByTestId("purchase-total")).toHaveText("5 de ouro");
    await purchase.getByRole("button", { name: "Confirmar compra" }).click();
    await expect(purchase).toBeHidden();
    await expect(other.getByTestId("market-notice")).toContainText("Compra concluída: 1 × Espada de treino por 5 de ouro.");
    await expect(goldBalance(other, "1")).toBeVisible();
    await expect(row).toHaveCount(0);

    await other.goto("/mercado?aba=historico");
    const bought = other.getByRole("list", { name: "Histórico de negociações" }).locator(":scope > li");
    await expect(bought).toHaveCount(1);
    await expect(bought.getByTestId("trade-counterparty")).toHaveText(seller);
    await expect(bought.getByTestId("trade-total")).toHaveText("5");

    // A espada agora é do comprador, livre, e o vendedor não a tem mais.
    await other.goto("/inventario");
    await expect(other.getByRole("button", { name: /Espada de treino.*livre/ })).toBeVisible();
    expect(buyer).not.toBe(seller);
  } finally {
    await context.close();
  }

  // O vendedor vê a venda: comprador, taxa e líquido; o anúncio aparece como vendido e o ouro entrou.
  await page.goto("/mercado?aba=historico");
  const sales = page.getByRole("list", { name: "Histórico de negociações" }).locator(":scope > li");
  await expect(sales).toHaveCount(1);
  await expect(sales.getByTestId("trade-counterparty")).toBeVisible();
  await expect(sales.getByTestId("trade-fee")).toHaveText("1");
  await expect(sales.getByTestId("trade-net")).toHaveText("4");
  await page.getByRole("radiogroup", { name: "Compras ou vendas" }).getByText("Compras", { exact: true }).click();
  await expect(page.getByTestId("history-empty")).toBeVisible();
  await page.getByRole("radiogroup", { name: "Compras ou vendas" }).getByText("Vendas", { exact: true }).click();
  await expect(sales).toHaveCount(1);
  await expect(goldBalance(page, "4")).toBeVisible();

  await page.goto("/mercado?aba=anuncios");
  const sold = page.getByRole("list", { name: "Seus anúncios" }).locator(":scope > li");
  await expect(sold.getByTestId("listing-status")).toHaveText("Vendido");
  await expect(sold.getByTestId("listing-full-net")).toHaveText("4");
});
