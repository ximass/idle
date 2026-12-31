import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { panelOf } from "../e2e/helpers";
import { syncNow } from "./helpers";

const api = "http://127.0.0.1:3012";
const minuteMs = 60_000;

/**
 * Coleta e fabricação com API e banco reais (M4.01): iniciar a coleta, avançar o relógio do servidor, encerrar e ver
 * produtos e XP; depois fabricar uma receita inicial com os minérios coletados.
 */
test("coleta e fabricação de ponta a ponta", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Criar conta" }).click();
  await page.getByLabel("E-mail").fill(`profissoes-${randomUUID()}@example.test`);
  await page.getByLabel("Nome de usuário").fill(`u${randomUUID().replaceAll("-", "").slice(0, 12)}`);
  await page.getByLabel("Senha", { exact: true }).fill("uma frase longa para testar profissões");
  await page.getByRole("button", { name: "Criar conta" }).last().click();
  await expect(page.getByRole("heading", { name: "Acampamento" })).toBeVisible();

  await page.goto("/equipe");
  await panelOf(page).getByRole("button", { name: /Recrutar personagem/ }).first().click();
  const recruit = page.getByRole("dialog", { name: "Recrutar personagem" });
  await recruit.getByRole("button", { name: "Recrutar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Guerreiro" })).toBeVisible();

  // A navegação pela interface cobre o menu Mais no celular e a lateral no desktop.
  if ((page.viewportSize()?.width ?? 0) < 768) {
    await page.getByRole("button", { name: "Mais" }).click();
    await page.getByRole("dialog", { name: "Mais" }).getByRole("link", { name: "Profissões" }).click();
  } else {
    await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Profissões" }).click();
  }
  // O conteúdo das Profissões fica no painel; o HUD da equipe repete o estado das atividades.
  const main = panelOf(page);
  await expect(page.getByRole("heading", { name: "Profissões", level: 1 })).toBeVisible();
  const section = main.getByLabel("Seção de profissões");
  await section.selectOption("levels");
  await expect(main.getByRole("meter", { name: "Experiência em Mineração" })).toHaveAttribute("aria-valuenow", "0");
  await section.selectOption("catalog");
  const node = main.getByLabel("Local de coleta");
  await node.selectOption("green-fields:iron-outcrop");
  await expect(main.getByRole("button", { name: "Coletar: Afloramento de ferro" })).toBeDisabled();
  await node.selectOption("green-fields:copper-vein");

  await main.getByRole("button", { name: "Coletar: Veio de cobre" }).click();
  await expect(main.getByRole("heading", { name: "Coletando: Veio de cobre" })).toBeVisible();
  await expect(main.getByRole("figure", { name: "Campo de batalha" })).toHaveCount(0);

  // Cinco minutos de servidor rendem ao menos dez ciclos de 30 s.
  expect((await request.post(`${api}/test/clock`, { data: { advanceMs: 5 * minuteMs } })).ok()).toBe(true);
  await syncNow(page);
  const running = main.getByLabel("Seção do ofício em andamento");
  await running.selectOption("details");
  await expect(main.getByText("Ciclos confirmados")).toBeVisible();
  await main.getByRole("button", { name: "Parar coleta" }).click();
  const stop = page.getByRole("dialog", { name: "Parar a coleta?" });
  await stop.getByRole("button", { name: "Parar coleta" }).click();
  await expect(stop).toBeHidden();
  // O ciclo em andamento nunca é cortado: a parada fica agendada e a coleta segue aberta até o fim do ciclo.
  await expect(main.getByText(/A coleta termina ao fim do ciclo atual, às/)).toBeVisible();
  await expect(main.getByRole("button", { name: "Parar coleta" })).toBeDisabled();
  expect((await request.post(`${api}/test/clock`, { data: { advanceMs: 30_000 } })).ok()).toBe(true);
  await syncNow(page);
  await expect(main.getByRole("heading", { name: "Última atividade" })).toBeVisible();
  await expect(main.getByText("Atividade interrompida", { exact: true })).toBeVisible();
  const result = main.getByLabel("Seção do resultado");
  await result.selectOption("products");
  const products = main.getByRole("list", { name: "Produtos obtidos" });
  await expect(products).toContainText("Minério de cobre");
  const ore = Number((await products.textContent())?.match(/×\s*(\d+)/)?.[1]);
  expect(ore).toBeGreaterThanOrEqual(10);
  await result.selectOption("xp");
  await expect(main.getByText(`Mineração: +${ore * 4} XP.`)).toBeVisible();
  await section.selectOption("levels");
  await expect(main.getByRole("meter", { name: "Experiência em Mineração" })).toHaveAttribute("aria-valuenow", String(ore * 4));

  // Fabricação com a receita inicial da Ferraria: três minérios por lingote.
  await section.selectOption("catalog");
  await main.getByRole("tab", { name: "Fabricação" }).click();
  await expect(main.getByLabel("Receita de fabricação")).toHaveValue("smelt-copper-ingot");
  await expect(main.getByText(`(tem ${ore})`)).toBeVisible();
  const add = main.getByRole("button", { name: "Adicionar à fila: Fundir lingote de cobre" });
  await add.click();
  await add.click();
  await main.getByRole("button", { name: "Abrir fila" }).click();
  const queue = page.getByRole("dialog", { name: "Fila de fabricação" });
  await queue.getByRole("button", { name: "Revisar reserva" }).click();
  await expect(queue.getByRole("list", { name: "Insumos reservados" })).toContainText("Suficiente.");
  await queue.getByRole("button", { name: "Iniciar fabricação" }).click();
  await expect(queue).toBeHidden();
  await expect(main.getByRole("heading", { name: "Fabricando: Fundir lingote de cobre, 2 unidades" })).toBeVisible();
  // A reserva exibida é a persistida pela API: três minérios por unidade, sem ouro nesta receita.
  await running.selectOption("stock");
  await expect(main.getByRole("list", { name: "Insumos ainda reservados" })).toContainText("Minério de cobre×6");

  // Duas unidades de 20 s terminam dentro de um minuto de servidor; a fila conclui sozinha.
  expect((await request.post(`${api}/test/clock`, { data: { advanceMs: minuteMs } })).ok()).toBe(true);
  await syncNow(page);
  await expect(main.getByRole("heading", { name: "Última atividade" })).toBeVisible();
  await expect(main.getByText("Fila de fabricação concluída", { exact: true })).toBeVisible();
  await result.selectOption("products");
  await expect(main.getByRole("list", { name: "Produtos obtidos" })).toContainText("Lingote de cobre");
  await result.selectOption("consumed");
  await expect(main.getByRole("list", { name: "Insumos consumidos" })).toContainText("Minério de cobre");
  await result.selectOption("xp");
  await expect(main.getByText("Ferraria: +10 XP.")).toBeVisible();

  await page.goto("/inventario");
  await expect(page.getByRole("button", { name: /Lingote de cobre\s*2 unidades/ })).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(`Minério de cobre\\s*${ore - 6} unidades`) })).toBeVisible();
});
