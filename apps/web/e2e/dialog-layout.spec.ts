import { expect, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, isSheetLayout } from "./helpers";
import { mockApi, populatedState } from "./mock-api";

test("a janela da conta mantém navegação e ação à vista em uma tela baixa", async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error("Viewport de teste indisponível.");
  await page.setViewportSize({ width: viewport.width, height: 580 });
  await mockApi(page, populatedState());
  await page.goto("/");
  const sheet = isSheetLayout(page);
  const trigger = page.getByRole("button", { name: sheet ? "Mais" : "Conta", exact: true });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: sheet ? "Mais" : "Conta", exact: true });
  await expectAdaptiveDialog(page, dialog);
  const body = dialog.locator("[data-dialog-body]");
  expect(await body.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await expect(dialog.getByRole("button", { name: "Sair da conta" })).toBeInViewport();
  if (sheet) await expect(dialog.getByRole("link", { name: "Guia" })).toBeInViewport();
  await capture(page, "conta-viewport-baixo");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("atalhos da segunda linha do HUD não cobrem o título de janelas", async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error("Viewport de teste indisponível.");
  await page.setViewportSize({ width: viewport.width, height: 620 });
  await mockApi(page, populatedState());
  await page.goto("/");
  const starts = page.getByTestId("restart-hero").filter({ visible: true });
  await expect(starts.first()).toBeVisible();
  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Mundo", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Mundo", exact: true })).toBeInViewport();
  await expect(starts).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Iniciar atividade de Guerreiro" })).toBeInViewport();
  await page.getByRole("button", { name: "Voltar ao jogo", exact: true }).click();
  await expect(starts.first()).toBeVisible();
});

test("Capital e Guia ocupam a área útil sem expandir as demais janelas", async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error("Viewport de teste indisponível.");
  await page.setViewportSize({ width: viewport.width, height: 715 });
  await mockApi(page, populatedState());
  for (const [route, title] of [["/capital", "Capital"], ["/guia", "Guia do jogo"]] as const) {
    await page.goto(route);
    const panel = page.getByRole("region", { name: title, exact: true });
    await expect(panel).toBeVisible();
    const bounds = await panel.boundingBox();
    const dock = await page.getByRole("navigation", { name: "Principal" }).boundingBox();
    if (bounds === null || dock === null) throw new Error("Janela ou navegação sem geometria.");
    expect(bounds.width).toBeGreaterThan(viewport.width - 52);
    expect(bounds.height).toBeGreaterThan(540);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(dock.y + 1);
    await expect(panel.getByRole("button", { name: "Voltar ao jogo" })).toBeInViewport();
  }
  await page.goto("/inventario");
  const bag = page.getByRole("region", { name: "Bolsa", exact: true });
  await expect(bag).toBeVisible();
  await expect(bag).not.toHaveClass(/panel-expanded/);
});
