import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const api = "http://127.0.0.1:3012";
const hourMs = 3_600_000;

/**
 * login → personagem → atividade → retorno → recompensa → equipar → reiniciar, pela interface,
 * com API e banco reais. O "retorno" avança o relógio do servidor de teste em duas horas.
 */
test("primeiro ciclo jogável completo", async ({ page, request }) => {
  const email = `fluxo-${randomUUID()}@example.test`;
  const password = "uma frase longa para o fluxo completo";
  const name = `Fluxo ${test.info().project.name}`;

  await page.goto("/");
  await page.getByRole("tab", { name: "Criar conta" }).click();
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Criar conta" }).last().click();
  await expect(page.getByRole("heading", { name: "Sua equipe começa aqui" })).toBeVisible();

  // Sair e entrar de novo cobre o login com a conta recém-criada.
  if ((page.viewportSize()?.width ?? 0) < 768) {
    await page.getByRole("button", { name: "Mais" }).click();
    await page.getByRole("button", { name: "Sair da conta" }).click();
  } else {
    await page.getByRole("button", { name: "Sair" }).click();
  }
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).last().click();

  await page.getByRole("button", { name: "Recrutar personagem", exact: true }).click();
  await page.getByRole("dialog", { name: "Recrutar personagem" }).getByLabel("Nome").fill(name);
  await page.getByRole("button", { name: "Recrutar", exact: true }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();

  const panel = page.getByRole("tabpanel");
  await panel.getByText("test-boots-fields").click();
  await panel.getByRole("button", { name: "Iniciar atividade" }).click();
  await expect(panel.getByRole("progressbar", { name: "Andamento da atividade" })).toBeVisible();

  const field = panel.getByRole("figure", { name: "Campo de batalha" });
  await expect(field).toHaveAttribute("data-phase", "searching");
  await expect(field).toHaveAttribute("data-phase", "combat", { timeout: 12_000 });
  await expect(field.locator("canvas")).toBeVisible();

  const clock = await request.post(`${api}/test/clock`, { data: { advanceMs: 2 * hourMs } });
  expect(clock.ok()).toBe(true);

  // Retorno: a página reconcilia a atividade e mostra o relatório do período.
  await page.reload();
  const report = page.getByRole("dialog", { name: "Enquanto você esteve fora" });
  await expect(report).toBeVisible();
  await expect(report.getByText(name)).toBeVisible();
  await expect(report.getByText("Botas de treino")).toBeVisible();
  await report.getByRole("button", { name: "Continuar" }).click();
  await expect(report).toBeHidden();

  await panel.getByRole("link", { name: "Ver último combate" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`^${name} contra `) })).toBeVisible();
  await page.getByRole("button", { name: "Ir ao resultado" }).click();
  await expect(page.getByRole("heading", { name: /^(Vitória|Derrota|Empate no tempo limite)$/ })).toBeVisible();

  await page.goto("/inventario");
  await page.getByRole("button", { name: /Botas de treino\s*Pés, livre/ }).first().click();
  const item = page.getByRole("dialog", { name: "Botas de treino" });
  await expect(item.getByText("Em atividade; equipar encerra a atividade.")).toBeVisible();
  await item.getByRole("button", { name: "Equipar" }).click();
  await expect(item.getByText("Em uso")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/equipe");
  await page.getByRole("link", { name: new RegExp(name) }).first().click();
  await expect(panel.getByRole("heading", { name: "Última atividade" })).toBeVisible();
  await page.getByRole("tab", { name: "Equipamento" }).click();
  await expect(page.getByRole("button", { name: /Pés\s*Botas de treino/ })).toBeVisible();
  await expect(page.locator('[data-layer="training-boots"]')).toBeVisible();
  await page.getByRole("tab", { name: "Atividade" }).click();
  await panel.getByText("Campos Verdes").click();
  await panel.getByRole("button", { name: "Reiniciar atividade" }).click();
  await expect(panel.getByRole("progressbar", { name: "Andamento da atividade" })).toBeVisible();
  await expect(panel.getByText(/termina em/)).toBeVisible();
});
